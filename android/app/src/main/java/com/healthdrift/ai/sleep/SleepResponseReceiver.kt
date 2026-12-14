package com.healthdrift.ai.sleep

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.widget.Toast

class SleepResponseReceiver : BroadcastReceiver() {

    companion object {

        const val ACTION_WAKE_YES =
            "com.healthdrift.ai.sleep.WAKE_YES"

        const val ACTION_WAKE_NO =
            "com.healthdrift.ai.sleep.WAKE_NO"
    }


    override fun onReceive(
        context: Context,
        intent: Intent?
    ) {

        when (intent?.action) {

            // -----------------------------------------
            // USER CONFIRMED SLEEP
            // -----------------------------------------

            SleepNotification.ACTION_SLEEP_YES -> {
                val promptProbability =
                    intent?.getIntExtra(
                        SleepNotification.EXTRA_SLEEP_ONSET_PROBABILITY,
                        -1
                    ) ?: -1
                val onsetProbability =
                    if (promptProbability >= 0) promptProbability else 0

                SleepPreferences.startSleepSession(context, onsetProbability)

                Toast.makeText(
                    context,
                    "Sleep started. Health Drift AI is tracking.",
                    Toast.LENGTH_LONG
                ).show()
            }


            // -----------------------------------------
            // USER SAID THEY ARE NOT SLEEPING
            // -----------------------------------------

            SleepNotification.ACTION_SLEEP_NO -> {
                if (SleepPreferences.getActiveSleepSession(context) == null) {
                    SleepPreferences.setSleepStarted(context, false)
                }

                Toast.makeText(
                    context,
                    "Okay. We will continue monitoring.",
                    Toast.LENGTH_SHORT
                ).show()
            }


            // -----------------------------------------
            // USER IS NOT SURE
            // -----------------------------------------

            SleepNotification.ACTION_SLEEP_NOT_SURE -> {

                Toast.makeText(
                    context,
                    "No problem. We will continue monitoring.",
                    Toast.LENGTH_SHORT
                ).show()
            }


            // -----------------------------------------
            // USER CONFIRMED THEY ARE AWAKE
            // -----------------------------------------

            ACTION_WAKE_YES -> {
                val sessionId =
                    intent?.getStringExtra(SleepNotification.EXTRA_WAKE_SESSION_ID)
                        ?: SleepPreferences.getActiveSleepSession(context)?.sessionId
                        ?: ""
                val wakeSource =
                    intent?.getStringExtra(SleepNotification.EXTRA_WAKE_SOURCE)
                        ?: SleepPreferences.WAKE_SOURCE_APP_RESUME
                val session =
                    SleepPreferences.getActiveSleepSession(context)

                if (session == null || session.sessionId != sessionId) {
                    Toast.makeText(
                        context,
                        "No active sleep session was found.",
                        Toast.LENGTH_LONG
                    ).show()
                    return
                }

                val sleepEndTime = System.currentTimeMillis()
                val prepared = SleepPreferences.prepareSleepCompletion(
                    context,
                    session.sessionId,
                    sleepEndTime,
                    wakeSource
                )
                if (!prepared) {
                    Toast.makeText(
                        context,
                        "Unable to prepare sleep completion.",
                        Toast.LENGTH_LONG
                    ).show()
                    return
                }

                val saved = SleepPreferences.completePendingSleepSession(context)
                if (!saved) {
                    Toast.makeText(
                        context,
                        "Sleep completion could not be stored. It can be recovered from the app.",
                        Toast.LENGTH_LONG
                    ).show()
                    return
                }

                SleepPreferences.markWakePromptYes(context)

                val sleepDuration = sleepEndTime - session.startTime
                val totalMinutes = sleepDuration / 60000L

                val hours =
                    totalMinutes / 60

                val minutes =
                    totalMinutes % 60


                Toast.makeText(
                    context,
                    "Sleep saved: ${hours}h ${minutes}m",
                    Toast.LENGTH_LONG
                ).show()
            }

            // -----------------------------------------
            // USER IS STILL SLEEPING
            // -----------------------------------------

            ACTION_WAKE_NO -> {
                SleepPreferences.markWakePromptNo(context)
                Toast.makeText(
                    context,
                    "Okay. Sleep monitoring continues.",
                    Toast.LENGTH_SHORT
                ).show()
            }
        }
    }
}