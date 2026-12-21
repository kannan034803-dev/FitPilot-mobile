package com.fitpilot.foodscan

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.os.SystemClock
import android.util.Log
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.fitpilot.specs.NativeFoodScannerSpec
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.common.model.LocalModel
import com.google.mlkit.vision.barcode.BarcodeScanner
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.label.ImageLabeler
import com.google.mlkit.vision.label.ImageLabeling
import com.google.mlkit.vision.label.custom.CustomImageLabelerOptions
import java.io.IOException
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.min

/**
 * Reads food photos on the phone with Google ML Kit, for the Food tab (src/foodScanner.ts):
 * recognises the dish with Google's AIY food classifier (assets/food_model) and reads product
 * barcodes. Photos never leave the phone.
 */
class FoodScannerModule(reactContext: ReactApplicationContext) : NativeFoodScannerSpec(reactContext) {

  // The work is slow (tens to hundreds of ms) so it runs off the JavaScript and UI threads: one
  // thread for the dish model and one for barcodes, so a photo is checked for both at once. Each
  // client below is only ever touched from its own thread.
  private val dishWorker: ExecutorService = Executors.newSingleThreadExecutor()
  private val barcodeWorker: ExecutorService = Executors.newSingleThreadExecutor()
  private var labeler: ImageLabeler? = null
  private var scanner: BarcodeScanner? = null

  override fun warmUp(promise: Promise) {
    // A blank picture through each model: the first run loads and prepares it, which takes seconds.
    val blank = InputImage.fromBitmap(Bitmap.createBitmap(224, 224, Bitmap.Config.ARGB_8888), 0)
    val dishReady = dishWorker.submit { Tasks.await(dishLabeler().process(blank)) }
    barcodeWorker.execute {
      try {
        val t0 = SystemClock.elapsedRealtime()
        Tasks.await(barcodeScanner().process(blank))
        dishReady.get()
        Log.d(TAG, "warmUp: ${SystemClock.elapsedRealtime() - t0} ms")
        promise.resolve(null)
      } catch (e: Exception) {
        promise.reject("warm_up_failed", "Couldn't prepare the photo reader: ${e.message}", e)
      }
    }
  }

  override fun recognizeDish(photoUri: String, promise: Promise) {
    dishWorker.execute {
      try {
        val t0 = SystemClock.elapsedRealtime()
        val image = InputImage.fromBitmap(uprightSquare(Uri.parse(photoUri)), 0)
        val t1 = SystemClock.elapsedRealtime()
        val client = dishLabeler()
        val t2 = SystemClock.elapsedRealtime()
        val labels = Tasks.await(client.process(image))
        Log.d(TAG, "recognizeDish: photo ${t1 - t0} ms, model ${t2 - t1} ms, run ${SystemClock.elapsedRealtime() - t2} ms")
        val guesses = Arguments.createArray()
        for (label in labels) {
          guesses.pushMap(
              Arguments.createMap().apply {
                putInt("index", label.index)
                putDouble("confidence", label.confidence.toDouble())
              })
        }
        promise.resolve(guesses)
      } catch (e: Exception) {
        promise.reject("dish_failed", "Couldn't recognise the photo: ${e.message}", e)
      }
    }
  }

  override fun scanBarcodes(photoUri: String, promise: Promise) {
    barcodeWorker.execute {
      try {
        // fromFilePath turns the photo upright using its EXIF orientation.
        val t0 = SystemClock.elapsedRealtime()
        val image = InputImage.fromFilePath(reactApplicationContext, Uri.parse(photoUri))
        val t1 = SystemClock.elapsedRealtime()
        val client = barcodeScanner()
        val t2 = SystemClock.elapsedRealtime()
        val barcodes = Tasks.await(client.process(image))
        Log.d(TAG, "scanBarcodes: photo ${t1 - t0} ms, scanner ${t2 - t1} ms, run ${SystemClock.elapsedRealtime() - t2} ms")
        val found = Arguments.createArray()
        for (barcode in barcodes) {
          val value = barcode.rawValue ?: continue
          found.pushMap(
              Arguments.createMap().apply {
                putString("value", value)
                putString("format", formatName(barcode.format))
              })
        }
        promise.resolve(found)
      } catch (e: Exception) {
        promise.reject("barcode_failed", "Couldn't read the photo: ${e.message}", e)
      }
    }
  }

  override fun invalidate() {
    dishWorker.execute {
      labeler?.close()
      labeler = null
    }
    barcodeWorker.execute {
      scanner?.close()
      scanner = null
    }
    dishWorker.shutdown()
    barcodeWorker.shutdown()
    super.invalidate()
  }

  private fun dishLabeler(): ImageLabeler =
      labeler
          ?: ImageLabeling.getClient(
                  CustomImageLabelerOptions.Builder(LocalModel.Builder().setAssetFilePath(MODEL_ASSET).build())
                      .setConfidenceThreshold(MIN_CONFIDENCE)
                      .setMaxResultCount(MAX_GUESSES)
                      .build())
              .also { labeler = it }

  private fun barcodeScanner(): BarcodeScanner =
      scanner
          ?: BarcodeScanning.getClient(
                  BarcodeScannerOptions.Builder()
                      .setBarcodeFormats(
                          Barcode.FORMAT_EAN_13, Barcode.FORMAT_EAN_8, Barcode.FORMAT_UPC_A, Barcode.FORMAT_UPC_E)
                      .build())
              .also { scanner = it }

  /** The photo, upright and cropped to a centred square: the model expects a well-framed dish. */
  private fun uprightSquare(uri: Uri): Bitmap {
    val resolver = reactApplicationContext.contentResolver
    val rotation =
        try {
          resolver.openInputStream(uri)?.use { exifRotation(ExifInterface(it)) } ?: 0
        } catch (e: IOException) {
          0 // no readable EXIF data: assume it is upright
        }
    val photo =
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it) }
            ?: throw IOException("can't open $uri")
    val size = min(photo.width, photo.height)
    val turn = Matrix().apply { postRotate(rotation.toFloat()) }
    return Bitmap.createBitmap(photo, (photo.width - size) / 2, (photo.height - size) / 2, size, size, turn, true)
  }

  private fun exifRotation(exif: ExifInterface): Int =
      when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
        ExifInterface.ORIENTATION_ROTATE_90 -> 90
        ExifInterface.ORIENTATION_ROTATE_180 -> 180
        ExifInterface.ORIENTATION_ROTATE_270 -> 270
        else -> 0
      }

  private fun formatName(format: Int): String =
      when (format) {
        Barcode.FORMAT_EAN_13 -> "EAN_13"
        Barcode.FORMAT_EAN_8 -> "EAN_8"
        Barcode.FORMAT_UPC_A -> "UPC_A"
        Barcode.FORMAT_UPC_E -> "UPC_E"
        else -> "OTHER"
      }

  private companion object {
    const val TAG = "FitPilotFoodScan"
    /** Google AIY food classifier V1 (Apache License 2.0); see assets/food_model/NOTICE.txt. */
    const val MODEL_ASSET = "food_model/aiy_food_v1.tflite"
    const val MAX_GUESSES = 5
    const val MIN_CONFIDENCE = 0.01f
  }
}
