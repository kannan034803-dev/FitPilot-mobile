package com.fitpilot.foodscan

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.fitpilot.specs.NativeFoodScannerSpec

/** Registers [FoodScannerModule]; added to the package list in MainApplication. */
class FoodScannerPackage : BaseReactPackage() {

  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
      if (name == NativeFoodScannerSpec.NAME) FoodScannerModule(reactContext) else null

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    mapOf(
        NativeFoodScannerSpec.NAME to
            ReactModuleInfo(
                name = NativeFoodScannerSpec.NAME,
                className = NativeFoodScannerSpec.NAME,
                canOverrideExistingModule = false,
                needsEagerInit = false,
                isCxxModule = false,
                isTurboModule = true,
            ),
    )
  }
}
