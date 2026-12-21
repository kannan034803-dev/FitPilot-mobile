package com.fitpilot.keywatch

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfo
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.fitpilot.specs.NativeKeyWatchSpec

/** Registers [KeyWatchModule]; added to the package list in MainApplication. */
class KeyWatchPackage : BaseReactPackage() {

  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? =
      if (name == NativeKeyWatchSpec.NAME) KeyWatchModule(reactContext) else null

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider {
    mapOf(
        NativeKeyWatchSpec.NAME to
            ReactModuleInfo(
                name = NativeKeyWatchSpec.NAME,
                className = NativeKeyWatchSpec.NAME,
                canOverrideExistingModule = false,
                needsEagerInit = false,
                isCxxModule = false,
                isTurboModule = true,
            ),
    )
  }
}
