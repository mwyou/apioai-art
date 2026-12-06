package com.apioai.art

import android.os.Bundle
import android.content.Context
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  companion object {
    init { System.loadLibrary("apioai_art_lib") }

    @JvmStatic
    external fun initCertificateVerifier(context: Context)
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    initCertificateVerifier(applicationContext)
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }
}
