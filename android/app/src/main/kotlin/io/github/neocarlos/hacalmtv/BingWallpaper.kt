package io.github.neocarlos.hacalmtv

import android.content.Context
import android.util.Log
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Bing's photo of the day, offered as the first background. Asked from Android rather than the page,
 * because bing.com doesn't let other sites (CORS) read its answer; the photo itself the page loads
 * straight from Bing. Asked at most once a day; the last address is kept, so a TV without internet
 * still shows yesterday's photo.
 */
object BingWallpaper {
    private const val TAG = "CalmTV"
    private const val API = "https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=de-DE"
    private const val PREFS = "bing"

    @Volatile
    private var fetching = false

    /**
     * Bing changes its photo at its own time of day, not at our midnight (for Germany often in the
     * morning), so it's asked again whenever the last answer is older than this.
     */
    private const val MAX_AGE_MS = 3 * 60 * 60 * 1000L

    /** The photo's address (1920×1080), or "" before the first answer. */
    fun url(ctx: Context): String {
        val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val cached = prefs.getString("url", "").orEmpty()
        val age = System.currentTimeMillis() - prefs.getLong("at", 0L)
        if (cached.isNotEmpty() && age in 0..MAX_AGE_MS) return cached

        // Nothing yet: wait for the first answer (briefly). Otherwise answer with the last photo now,
        // and ask Bing in the background for the next time the page asks.
        if (cached.isEmpty()) return fetch(ctx) ?: ""
        if (!fetching) {
            fetching = true
            Thread { fetch(ctx); fetching = false }.start()
        }
        return cached
    }

    private fun fetch(ctx: Context): String? = try {
        val c = URL(API).openConnection() as HttpURLConnection
        c.connectTimeout = 3000
        c.readTimeout = 4000
        val text = try {
            c.inputStream.bufferedReader().use { it.readText() }
        } finally {
            c.disconnect()
        }
        val base = JSONObject(text).getJSONArray("images").getJSONObject(0).getString("urlbase")
        val url = "https://www.bing.com${base}_1920x1080.jpg"
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("url", url).putLong("at", System.currentTimeMillis()).apply()
        url
    } catch (e: Exception) {
        Log.w(TAG, "Bing photo of the day: ${e.javaClass.simpleName}")
        null
    }
}
