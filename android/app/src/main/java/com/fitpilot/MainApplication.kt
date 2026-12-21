package com.fitpilot

import android.app.Application
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.fitpilot.foodscan.FoodScannerPackage
import com.fitpilot.keywatch.KeyWatchPackage

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // FitPilot's own native modules: background NVIDIA key check and notification, and
          // reading food photos (dish recognition and barcodes) on the phone.
          add(KeyWatchPackage())
          add(FoodScannerPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
  }
}
