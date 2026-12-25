package com.heetshah.focusgarden

import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.accessibility.AccessibilityManager
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import com.google.android.material.materialswitch.MaterialSwitch
import java.util.Locale

class MainActivity : AppCompatActivity() {

    private val handler = Handler(Looper.getMainLooper())

    private lateinit var tvStatus: TextView
    private lateinit var tvTimer: TextView
    private lateinit var etCustomMinutes: EditText
    private lateinit var btnStartPause: Button
    private lateinit var btnReset: Button
    private lateinit var btnEnableAccess: Button
    private lateinit var btnPickApps: Button
    private lateinit var tvBlockerStatus: TextView
    private lateinit var switchFocusLock: MaterialSwitch

    private val ticker = object : Runnable {
        override fun run() {
            renderTimer()
            if (FocusState.isRunning(this@MainActivity)) {
                handler.postDelayed(this, 250L)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        tvStatus = findViewById(R.id.tvStatus)
        tvTimer = findViewById(R.id.tvTimer)
        etCustomMinutes = findViewById(R.id.etCustomMinutes)
        btnStartPause = findViewById(R.id.btnStartPause)
        btnReset = findViewById(R.id.btnReset)
        btnEnableAccess = findViewById(R.id.btnEnableAccess)
        btnPickApps = findViewById(R.id.btnPickApps)
        tvBlockerStatus = findViewById(R.id.tvBlockerStatus)
        switchFocusLock = findViewById(R.id.switchFocusLock)

        val presets = mapOf(
            R.id.btnPreset15 to 15,
            R.id.btnPreset25 to 25,
            R.id.btnPreset45 to 45,
            R.id.btnPreset60 to 60
        )
        presets.forEach { (id, mins) ->
            findViewById<Button>(id).setOnClickListener {
                if (FocusState.isRunning(this)) {
                    Toast.makeText(this, "Pause or reset the timer to change duration.", Toast.LENGTH_SHORT).show()
                    return@setOnClickListener
                }
                FocusState.setDurationMinutes(this, mins)
                etCustomMinutes.setText(mins.toString())
                renderTimer()
            }
        }

        findViewById<Button>(R.id.btnApplyMinutes).setOnClickListener {
            if (FocusState.isRunning(this)) {
                Toast.makeText(this, "Pause or reset the timer to change duration.", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            val parsed = etCustomMinutes.text.toString().toIntOrNull()
            if (parsed == null || parsed !in 1..180) {
                Toast.makeText(this, "Enter a number between 1 and 180 minutes.", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            FocusState.setDurationMinutes(this, parsed)
            renderTimer()
        }

        btnStartPause.setOnClickListener {
            if (FocusState.isRunning(this)) {
                FocusState.pauseTimer(this)
                handler.removeCallbacks(ticker)
            } else {
                FocusState.startTimer(this)
                handler.post(ticker)
            }
            renderTimer()
        }

        btnReset.setOnClickListener {
            handler.removeCallbacks(ticker)
            FocusState.resetTimer(this)
            renderTimer()
        }

        switchFocusLock.isChecked = FocusState.isLockEnabled(this)
        switchFocusLock.setOnCheckedChangeListener { _, isChecked ->
            FocusState.setLockEnabled(this, isChecked)
            if (isChecked && !isAccessibilityEnabled()) {
                Toast.makeText(this, "Tap 'Enable App Blocker Access' to turn on the service.", Toast.LENGTH_LONG).show()
            }
            renderLockStatus()
        }

        btnEnableAccess.setOnClickListener {
            startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        }

        btnPickApps.setOnClickListener {
            showAppPickerDialog()
        }

        etCustomMinutes.setText(FocusState.getDurationMinutes(this).toString())
    }

    override fun onResume() {
        super.onResume()
        switchFocusLock.isChecked = FocusState.isLockEnabled(this)
        renderTimer()
        renderLockStatus()
        if (FocusState.isRunning(this)) {
            handler.post(ticker)
        }
    }

    override fun onPause() {
        handler.removeCallbacks(ticker)
        super.onPause()
    }

    private fun renderTimer() {
        val running = FocusState.isRunning(this)
        val remaining = FocusState.getRemainingMs(this)
        val full = FocusState.getDurationMinutes(this) * 60_000L
        val totalSec = ((remaining + 999L) / 1000L).coerceAtLeast(0L)
        val min = totalSec / 60L
        val sec = totalSec % 60L

        tvTimer.text = String.format(Locale.US, "%02d:%02d", min, sec)
        val atFull = kotlin.math.abs(remaining - full) < 500L
        tvStatus.text = when {
            running -> "FOCUSING"
            !atFull -> "PAUSED"
            else -> "READY TO FOCUS"
        }
        btnStartPause.text = when {
            running -> "Pause"
            !atFull -> "Resume"
            else -> "Start"
        }
        btnReset.isEnabled = running || !atFull
    }

    private fun renderLockStatus() {
        val enabled = isAccessibilityEnabled()
        val count = FocusState.getBlockedPackages(this).size
        tvBlockerStatus.text = if (enabled) {
            "App blocker service: Ready"
        } else {
            "App blocker service: Off (enable in Settings)"
        }
        btnPickApps.text = "Choose Blocked Apps ($count selected)"
        btnEnableAccess.text = if (enabled) "App Blocker Access Enabled ✓" else "Enable App Blocker Access"
    }

    private fun isAccessibilityEnabled(): Boolean {
        val am = getSystemService(ACCESSIBILITY_SERVICE) as AccessibilityManager
        val list = am.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_GENERIC)
        return list.any {
            it.resolveInfo.serviceInfo.packageName == packageName &&
                it.resolveInfo.serviceInfo.name == FocusLockService::class.java.name
        }
    }

    private fun showAppPickerDialog() {
        val pm = packageManager
        val launcherIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val resolved = pm.queryIntentActivities(launcherIntent, PackageManager.MATCH_ALL)
        val defaultHomePkg = pm.resolveActivity(
            Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME),
            PackageManager.MATCH_DEFAULT_ONLY
        )?.activityInfo?.packageName

        val apps = resolved
            .mapNotNull { info ->
                val pkg = info.activityInfo.packageName
                if (pkg in FocusState.PROTECTED_PACKAGES || pkg == defaultHomePkg) null
                else pkg to info.loadLabel(pm).toString()
            }
            .distinctBy { it.first }
            .sortedBy { it.second.lowercase(Locale.ROOT) }

        if (apps.isEmpty()) {
            Toast.makeText(this, "No launchable apps found.", Toast.LENGTH_SHORT).show()
            return
        }

        val current = FocusState.getBlockedPackages(this).toMutableSet()
        val names = apps.map { it.second }.toTypedArray()
        val checked = BooleanArray(apps.size) { apps[it].first in current }

        AlertDialog.Builder(this)
            .setTitle("Choose Blocked Apps")
            .setMultiChoiceItems(names, checked) { _, which, isChecked ->
                val pkg = apps[which].first
                if (isChecked) current.add(pkg) else current.remove(pkg)
            }
            .setPositiveButton("Save") { _, _ ->
                FocusState.setBlockedPackages(this, current)
                renderLockStatus()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }
}
