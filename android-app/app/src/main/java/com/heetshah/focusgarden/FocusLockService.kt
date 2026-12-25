package com.heetshah.focusgarden

import android.accessibilityservice.AccessibilityService
import android.content.Intent
import android.view.accessibility.AccessibilityEvent

/**
 * Optional AccessibilityService that watches only window-change package names
 * while Focus Lock is enabled and a focus session is actively running.
 * It does NOT read screen text or send any data off the device.
 */
class FocusLockService : AccessibilityService() {

    private var lastRedirectMs = 0L

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        if (event == null || event.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return
        val pkg = event.packageName?.toString() ?: return

        if (pkg in FocusState.PROTECTED_PACKAGES) return
        if (!FocusState.isLockActiveNow(this)) return
        if (pkg !in FocusState.getBlockedPackages(this)) return

        // Avoid rapid redirect loops
        val now = System.currentTimeMillis()
        if (now - lastRedirectMs < 600L) return
        lastRedirectMs = now

        val appLabel = try {
            val info = packageManager.getApplicationInfo(pkg, 0)
            packageManager.getApplicationLabel(info).toString()
        } catch (_: Exception) {
            pkg
        }

        val intent = Intent(this, FocusBlockedActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            putExtra(FocusBlockedActivity.EXTRA_APP_LABEL, appLabel)
        }
        startActivity(intent)
    }

    override fun onInterrupt() {
        // Nothing to interrupt
    }
}
