package com.heetshah.focusgarden

import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.widget.Button
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import java.util.Locale

class FocusBlockedActivity : AppCompatActivity() {

    companion object {
        const val EXTRA_APP_LABEL = "extra_app_label"
    }

    private val handler = Handler(Looper.getMainLooper())
    private lateinit var tvCountdown: TextView

    private val ticker = object : Runnable {
        override fun run() {
            if (!FocusState.isLockActiveNow(this@FocusBlockedActivity)) {
                finish()
                return
            }
            val leftMs = FocusState.getRemainingMs(this@FocusBlockedActivity)
            val totalSec = ((leftMs + 999L) / 1000L).coerceAtLeast(0L)
            val min = totalSec / 60L
            val sec = totalSec % 60L
            tvCountdown.text = String.format(Locale.US, "%02d:%02d", min, sec)
            handler.postDelayed(this, 500L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_blocked)

        val appLabel = intent.getStringExtra(EXTRA_APP_LABEL) ?: "This app"
        findViewById<TextView>(R.id.tvBlockedApp).text =
            "$appLabel is paused until your focus timer finishes."
        tvCountdown = findViewById(R.id.tvBlockedCountdown)

        findViewById<Button>(R.id.btnReturnFocus).setOnClickListener {
            startActivity(Intent(this, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            })
            finish()
        }

        findViewById<Button>(R.id.btnEmergencyUnlock).setOnClickListener {
            FocusState.setLockEnabled(this, false)
            finish()
        }
    }

    override fun onResume() {
        super.onResume()
        handler.post(ticker)
    }

    override fun onPause() {
        handler.removeCallbacks(ticker)
        super.onPause()
    }
}
