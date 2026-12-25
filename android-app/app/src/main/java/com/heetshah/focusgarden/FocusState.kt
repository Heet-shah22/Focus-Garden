package com.heetshah.focusgarden

import android.content.Context
import android.content.SharedPreferences

/**
 * Single source of truth for Focus Garden's timer and optional Focus Lock state.
 * Auto-unlocks safely whenever endsAt <= now so the user is never locked out.
 */
object FocusState {
    private const val PREFS = "focus_garden_prefs"
    private const val KEY_DURATION_MIN = "duration_min"
    private const val KEY_REMAINING_MS = "remaining_ms"
    private const val KEY_IS_RUNNING = "is_running"
    private const val KEY_ENDS_AT = "ends_at"
    private const val KEY_LOCK_ENABLED = "lock_enabled"
    private const val KEY_BLOCKED_PACKAGES = "blocked_packages"

    /** Core system packages that can never be blocked. */
    val PROTECTED_PACKAGES = setOf(
        "com.heetshah.focusgarden",
        "com.android.systemui",
        "com.android.settings",
        "com.android.phone",
        "com.google.android.dialer",
        "com.samsung.android.dialer",
        "com.android.emergency",
        "com.google.android.packageinstaller",
        "com.android.packageinstaller"
    )

    private fun prefs(ctx: Context): SharedPreferences =
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun getDurationMinutes(ctx: Context): Int =
        prefs(ctx).getInt(KEY_DURATION_MIN, 25).coerceIn(1, 180)

    fun setDurationMinutes(ctx: Context, minutes: Int) {
        val clamped = minutes.coerceIn(1, 180)
        prefs(ctx).edit()
            .putInt(KEY_DURATION_MIN, clamped)
            .putLong(KEY_REMAINING_MS, clamped * 60_000L)
            .putBoolean(KEY_IS_RUNNING, false)
            .putLong(KEY_ENDS_AT, 0L)
            .apply()
    }

    fun getRemainingMs(ctx: Context): Long {
        val p = prefs(ctx)
        val isRunning = p.getBoolean(KEY_IS_RUNNING, false)
        val endsAt = p.getLong(KEY_ENDS_AT, 0L)
        if (isRunning && endsAt > 0L) {
            val left = endsAt - System.currentTimeMillis()
            if (left > 0L) return left
            // Timer expired — auto-unlock cleanly
            resetTimer(ctx)
            return getDurationMinutes(ctx) * 60_000L
        }
        val saved = p.getLong(KEY_REMAINING_MS, getDurationMinutes(ctx) * 60_000L)
        return if (saved > 0L) saved else getDurationMinutes(ctx) * 60_000L
    }

    fun isRunning(ctx: Context): Boolean {
        val p = prefs(ctx)
        if (!p.getBoolean(KEY_IS_RUNNING, false)) return false
        val endsAt = p.getLong(KEY_ENDS_AT, 0L)
        if (endsAt <= System.currentTimeMillis()) {
            resetTimer(ctx)
            return false
        }
        return true
    }

    fun getEndsAt(ctx: Context): Long = prefs(ctx).getLong(KEY_ENDS_AT, 0L)

    fun startTimer(ctx: Context) {
        val remaining = getRemainingMs(ctx)
        val endsAt = System.currentTimeMillis() + remaining
        prefs(ctx).edit()
            .putBoolean(KEY_IS_RUNNING, true)
            .putLong(KEY_ENDS_AT, endsAt)
            .putLong(KEY_REMAINING_MS, remaining)
            .apply()
    }

    fun pauseTimer(ctx: Context) {
        val remaining = getRemainingMs(ctx)
        prefs(ctx).edit()
            .putBoolean(KEY_IS_RUNNING, false)
            .putLong(KEY_ENDS_AT, 0L)
            .putLong(KEY_REMAINING_MS, remaining)
            .apply()
    }

    fun resetTimer(ctx: Context) {
        val full = getDurationMinutes(ctx) * 60_000L
        prefs(ctx).edit()
            .putBoolean(KEY_IS_RUNNING, false)
            .putLong(KEY_ENDS_AT, 0L)
            .putLong(KEY_REMAINING_MS, full)
            .apply()
    }

    fun isLockEnabled(ctx: Context): Boolean = prefs(ctx).getBoolean(KEY_LOCK_ENABLED, false)

    fun setLockEnabled(ctx: Context, enabled: Boolean) {
        prefs(ctx).edit().putBoolean(KEY_LOCK_ENABLED, enabled).apply()
    }

    fun getBlockedPackages(ctx: Context): Set<String> =
        prefs(ctx).getStringSet(KEY_BLOCKED_PACKAGES, emptySet())
            ?.filterNot { it in PROTECTED_PACKAGES }
            ?.toSet()
            ?: emptySet()

    fun setBlockedPackages(ctx: Context, packages: Set<String>) {
        val safe = packages.filterNot { it in PROTECTED_PACKAGES }.toSet()
        prefs(ctx).edit().putStringSet(KEY_BLOCKED_PACKAGES, safe).apply()
    }

    fun isLockActiveNow(ctx: Context): Boolean =
        isLockEnabled(ctx) && isRunning(ctx) && getBlockedPackages(ctx).isNotEmpty()
}
