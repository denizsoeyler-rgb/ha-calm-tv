package io.github.neocarlos.hacalmtv

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * Takes Home Assistant's address and a long-lived access token from adb, so the TV connects without
 * typing a password on HA's sign-in page with the remote:
 *   adb shell am broadcast -n io.github.neocarlos.hacalmtv/.HaSetupReceiver --es url http://192.168.1.20:8123 --es token <token>
 * An empty token ("") forgets it, back to the sign-in page. scripts/ha-token.ps1 does this after
 * checking the token with Home Assistant.
 *
 * Only the adb shell can send it: the manifest requires android.permission.DUMP, which the shell
 * has and ordinary apps can't get. The token itself is never logged.
 */
class HaSetupReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val raw = intent.getStringExtra("url")
        if (raw != null) {
            val url = Prefs.setHaUrl(context, raw)
            if (url == null) {
                resultData = "ERROR: not a valid Home Assistant address"
                return
            }
        }
        val token = intent.getStringExtra("token")?.trim()
        if (token == null) {
            resultData = "ERROR: no token"
            return
        }
        Prefs.setHaToken(context, token)
        Log.i(TAG, if (token.isEmpty()) "Home Assistant token forgotten" else "Home Assistant token saved")
        resultData = "OK"
    }

    companion object {
        private const val TAG = "CalmTV"
    }
}
