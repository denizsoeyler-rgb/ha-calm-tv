package io.github.neocarlos.hacalmtv

import android.content.Intent
import android.os.Build

/**
 * Which TV Calm TV runs on. One APK serves both:
 *  - Android TV / Google TV: Google's launcher is the stock home screen.
 *  - Fire TV (Fire OS, Android 11 or newer): Amazon's launcher is. Fire OS also sends Home to its
 *    own launcher whatever app holds the Home role, so the Home button service replaces it the same way.
 */
object Platform {
    /** Fire TV sticks and cubes report Amazon as the maker. */
    val isFireTv: Boolean = Build.MANUFACTURER.equals("Amazon", ignoreCase = true)

    private const val GOOGLE_LAUNCHER = "com.google.android.apps.tv.launcherx"
    private const val AMAZON_LAUNCHER = "com.amazon.tv.launcher"

    /** The stock launcher's package on this TV. */
    val stockLauncher: String get() = if (isFireTv) AMAZON_LAUNCHER else GOOGLE_LAUNCHER

    /**
     * True for the stock launcher's main home screen only, not its other screens (search, profiles,
     * settings...), which are left alone. Amazon's is ui.HomeActivity_vNext (Fire OS 8), older ones
     * ui.HomeActivity; Google's is home.HomeActivity.
     */
    fun isStockHome(pkg: String, cls: String): Boolean = when (pkg) {
        GOOGLE_LAUNCHER -> cls.endsWith(".home.HomeActivity")
        AMAZON_LAUNCHER -> cls.contains(".ui.HomeActivity")
        else -> false
    }

    /** Opens the stock home screen (Settings → "Use the TV's own home screen"). */
    fun stockHomeIntent(): Intent {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return if (isFireTv) intent.setPackage(AMAZON_LAUNCHER)
        else intent.setClassName(GOOGLE_LAUNCHER, "$GOOGLE_LAUNCHER.home.HomeActivity")
    }

    /** App stores to try for the top bar's store button: Google Play first, then Amazon's Appstore. */
    val stores = listOf("com.android.vending", "com.amazon.venezia")
}
