
package com.healthdrift.ai.sleep

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

object SleepPreferences {

    const val SLEEP_HISTORY_KEY = "sleep_history"

    private const val PREF_NAME = "health_drift_sleep"

    private const val SLEEP_HOUR = "sleep_hour"
    private const val SLEEP_MINUTE = "sleep_minute"

    private const val WAKE_HOUR = "wake_hour"
    private const val WAKE_MINUTE = "wake_minute"

    private const val SLEEP_STARTED = "sleep_started"
    private const val SLEEP_START_TIME = "sleep_start_time"

    private const val SLEEP_ACTIVE_SESSION_ID = "sleep_active_session_id"
    private const val SLEEP_ONSET_PROBABILITY = "sleep_onset_probability"
    private const val SLEEP_COMPLETION_PENDING = "sleep_completion_pending"
    private const val SLEEP_COMPLETION_SESSION_ID = "sleep_completion_session_id"
    private const val SLEEP_COMPLETION_END_TIME = "sleep_completion_end_time"
    private const val SLEEP_COMPLETION_PROBABILITY = "sleep_completion_probability"
    private const val SLEEP_COMPLETION_WAKE_SOURCE = "sleep_completion_wake_source"
    private const val SLEEP_COMPLETED_SESSION_ID = "sleep_completed_session_id"
    private const val SLEEP_WAKE_PROMPT_SESSION_ID = "sleep_wake_prompt_session_id"
    private const val SLEEP_WAKE_PROMPT_SHOWN_AT = "sleep_wake_prompt_shown_at"
    private const val SLEEP_WAKE_PROMPT_SOURCE = "sleep_wake_prompt_source"
    private const val SLEEP_WAKE_PROMPT_DEFER_UNTIL = "sleep_wake_prompt_defer_until"
    private const val SLEEP_STALE_RECOVERY_PENDING = "sleep_stale_recovery_pending"
    private const val SLEEP_ESTIMATED_WAKE_TIME = "sleep_estimated_wake_time"
    private const val SLEEP_ESTIMATED_WAKE_SOURCE = "sleep_estimated_wake_source"

    const val WAKE_SOURCE_MOVEMENT = "movement"
    const val WAKE_SOURCE_SCHEDULED_ALARM = "scheduled_alarm"
    const val WAKE_SOURCE_APP_RESUME = "app_resume"

    data class ActiveSleepSession(
        val sessionId: String,
        val startTime: Long,
        val onsetProbability: Int
    )

    private fun prefs(context: Context) =
        context.getSharedPreferences(
            PREF_NAME,
            Context.MODE_PRIVATE
        )

    // ---------------- USUAL SLEEP TIME ----------------

    fun saveSleepTime(context: Context, hour: Int, minute: Int) {
        prefs(context).edit()
            .putInt(SLEEP_HOUR, hour)
            .putInt(SLEEP_MINUTE, minute)
            .apply()
    }

    fun getSleepHour(context: Context): Int =
        prefs(context).getInt(SLEEP_HOUR, 23)

    fun getSleepMinute(context: Context): Int =
        prefs(context).getInt(SLEEP_MINUTE, 0)

    // ---------------- EXPECTED WAKE-UP TIME ----------------

    fun saveWakeTime(context: Context, hour: Int, minute: Int) {
        prefs(context).edit()
            .putInt(WAKE_HOUR, hour)
            .putInt(WAKE_MINUTE, minute)
            .apply()
    }

    fun getWakeHour(context: Context): Int =
        prefs(context).getInt(WAKE_HOUR, 7)

    fun getWakeMinute(context: Context): Int =
        prefs(context).getInt(WAKE_MINUTE, 0)

    // ---------------- CURRENT SLEEP SESSION ----------------

    fun setSleepStarted(context: Context, started: Boolean) {
        prefs(context).edit()
            .putBoolean(SLEEP_STARTED, started)
            .apply()

        if (!started) {
            clearActiveSession(context)
        }
    }

    fun isSleepStarted(context: Context): Boolean =
        prefs(context).getBoolean(SLEEP_STARTED, false)

    fun saveSleepStartTime(context: Context, timestamp: Long) {
        prefs(context).edit()
            .putLong(SLEEP_START_TIME, timestamp)
            .apply()

        if (timestamp > 0L && prefs(context).getString(SLEEP_ACTIVE_SESSION_ID, "")!!.isEmpty()) {
            prefs(context).edit()
                .putString(SLEEP_ACTIVE_SESSION_ID, UUID.randomUUID().toString())
                .commit()
        }
    }

    fun getSleepStartTime(context: Context): Long =
        prefs(context).getLong(SLEEP_START_TIME, 0L)

    fun startSleepSession(context: Context, onsetProbability: Int): ActiveSleepSession {
        val existing = getActiveSleepSession(context)
        if (existing != null) return existing

        val startTime = System.currentTimeMillis()
        val sessionId = UUID.randomUUID().toString()
        val probability = onsetProbability.coerceIn(0, 100)

        val committed = prefs(context).edit()
            .putBoolean(SLEEP_STARTED, true)
            .putLong(SLEEP_START_TIME, startTime)
            .putString(SLEEP_ACTIVE_SESSION_ID, sessionId)
            .putInt(SLEEP_ONSET_PROBABILITY, probability)
            .remove(SLEEP_COMPLETION_PENDING)
            .remove(SLEEP_COMPLETION_SESSION_ID)
            .remove(SLEEP_COMPLETION_END_TIME)
            .remove(SLEEP_COMPLETION_PROBABILITY)
            .remove(SLEEP_COMPLETION_WAKE_SOURCE)
            .remove(SLEEP_WAKE_PROMPT_DEFER_UNTIL)
            .commit()

        return if (committed) {
            ActiveSleepSession(sessionId, startTime, probability)
        } else {
            getActiveSleepSession(context) ?: ActiveSleepSession(sessionId, startTime, probability)
        }
    }

    fun getActiveSleepSession(context: Context): ActiveSleepSession? {
        val sessionId = prefs(context).getString(SLEEP_ACTIVE_SESSION_ID, "") ?: ""
        val startTime = prefs(context).getLong(SLEEP_START_TIME, 0L)

        if (sessionId.isEmpty() || startTime <= 0L) {
            if (prefs(context).getBoolean(SLEEP_STARTED, false) && startTime > 0L) {
                val recoveredId = UUID.randomUUID().toString()
                prefs(context).edit()
                    .putString(SLEEP_ACTIVE_SESSION_ID, recoveredId)
                    .commit()

                return ActiveSleepSession(
                    recoveredId,
                    startTime,
                    prefs(context).getInt(SLEEP_ONSET_PROBABILITY, 0)
                )
            }
            return null
        }

        return ActiveSleepSession(
            sessionId,
            startTime,
            prefs(context).getInt(SLEEP_ONSET_PROBABILITY, 0)
        )
    }

    fun getOnsetProbability(context: Context): Int =
        prefs(context).getInt(SLEEP_ONSET_PROBABILITY, 0).coerceIn(0, 100)

    fun prepareSleepCompletion(
        context: Context,
        sessionId: String,
        endTime: Long,
        wakeSource: String
    ): Boolean {
        val active = getActiveSleepSession(context) ?: return false
        if (active.sessionId != sessionId || endTime <= active.startTime) return false

        return prefs(context).edit()
            .putBoolean(SLEEP_COMPLETION_PENDING, true)
            .putString(SLEEP_COMPLETION_SESSION_ID, sessionId)
            .putLong(SLEEP_COMPLETION_END_TIME, endTime)
            .putInt(SLEEP_COMPLETION_PROBABILITY, active.onsetProbability)
            .putString(SLEEP_COMPLETION_WAKE_SOURCE, wakeSource)
            .commit()
    }

    fun recoverPendingSleepCompletion(context: Context): Boolean =
        completePendingSleepSession(context)

    fun completePendingSleepSession(context: Context): Boolean {
        return synchronized(this) {
            val preferences = prefs(context)

            if (!preferences.getBoolean(SLEEP_COMPLETION_PENDING, false)) return@synchronized true

            val sessionId = preferences.getString(SLEEP_COMPLETION_SESSION_ID, "") ?: ""
            val endTime = preferences.getLong(SLEEP_COMPLETION_END_TIME, 0L)
            val probability = preferences.getInt(SLEEP_COMPLETION_PROBABILITY, 0).coerceIn(0, 100)
            val active = getActiveSleepSession(context) ?: return@synchronized false
            val startTime = active.startTime

            if (sessionId.isEmpty() || sessionId != active.sessionId || endTime <= startTime) {
                preferences.edit()
                    .remove(SLEEP_COMPLETION_PENDING)
                    .remove(SLEEP_COMPLETION_SESSION_ID)
                    .remove(SLEEP_COMPLETION_END_TIME)
                    .remove(SLEEP_COMPLETION_PROBABILITY)
                    .remove(SLEEP_COMPLETION_WAKE_SOURCE)
                    .commit()

                return@synchronized false
            }

            val recordPersisted = if (historyContainsRecord(context, startTime, endTime, probability)) {
                true
            } else {
                saveSleepRecordLocked(context, startTime, endTime, probability)
            }

            if (!recordPersisted) return@synchronized false

            val completedCommitted = preferences.edit()
                .putString(SLEEP_COMPLETED_SESSION_ID, sessionId)
                .commit()

            if (!completedCommitted) return@synchronized false

            val clearedCommitted = preferences.edit()
                .remove(SLEEP_ACTIVE_SESSION_ID)
                .remove(SLEEP_ONSET_PROBABILITY)
                .remove(SLEEP_COMPLETION_PENDING)
                .remove(SLEEP_COMPLETION_SESSION_ID)
                .remove(SLEEP_COMPLETION_END_TIME)
                .remove(SLEEP_COMPLETION_PROBABILITY)
                .remove(SLEEP_COMPLETION_WAKE_SOURCE)
                .remove(SLEEP_WAKE_PROMPT_SESSION_ID)
                .remove(SLEEP_WAKE_PROMPT_SHOWN_AT)
                .remove(SLEEP_WAKE_PROMPT_SOURCE)
                .remove(SLEEP_WAKE_PROMPT_DEFER_UNTIL)
                .putBoolean(SLEEP_STARTED, false)
                .remove(SLEEP_START_TIME)
                .remove(SLEEP_STALE_RECOVERY_PENDING)
                .commit()

            return@synchronized clearedCommitted
        }
    }

    fun isWakePromptAllowed(context: Context, sessionId: String, now: Long): Boolean {
        val preferences = prefs(context)
        val active = getActiveSleepSession(context) ?: return false

        if (active.sessionId != sessionId) return false
        if (preferences.getBoolean(SLEEP_COMPLETION_PENDING, false)) return false
        if (preferences.getString(SLEEP_COMPLETED_SESSION_ID, "") == sessionId) return false

        val deferUntil = preferences.getLong(SLEEP_WAKE_PROMPT_DEFER_UNTIL, 0L)
        if (deferUntil > now) return false

        val promptSessionId = preferences.getString(SLEEP_WAKE_PROMPT_SESSION_ID, "") ?: ""
        val promptShownAt = preferences.getLong(SLEEP_WAKE_PROMPT_SHOWN_AT, 0L)

        if (promptSessionId == sessionId && now - promptShownAt < 30 * 60 * 1000L) {
            return false
        }

        return true
    }

    fun markWakePromptShown(
        context: Context,
        sessionId: String,
        source: String,
        shownAt: Long
    ): Boolean =
        prefs(context).edit()
            .putString(SLEEP_WAKE_PROMPT_SESSION_ID, sessionId)
            .putLong(SLEEP_WAKE_PROMPT_SHOWN_AT, shownAt)
            .putString(SLEEP_WAKE_PROMPT_SOURCE, source)
            .commit()

    fun markWakePromptYes(context: Context) {
        prefs(context).edit()
            .remove(SLEEP_WAKE_PROMPT_SESSION_ID)
            .remove(SLEEP_WAKE_PROMPT_SHOWN_AT)
            .remove(SLEEP_WAKE_PROMPT_SOURCE)
            .remove(SLEEP_WAKE_PROMPT_DEFER_UNTIL)
            .remove(SLEEP_STALE_RECOVERY_PENDING)
            .commit()
    }

    fun markWakePromptNo(context: Context) {
        prefs(context).edit()
            .remove(SLEEP_WAKE_PROMPT_SESSION_ID)
            .remove(SLEEP_WAKE_PROMPT_SHOWN_AT)
            .remove(SLEEP_WAKE_PROMPT_SOURCE)
            .putLong(SLEEP_WAKE_PROMPT_DEFER_UNTIL, System.currentTimeMillis() + 30 * 60 * 1000L)
            .commit()
    }

    fun markStaleRecoveryPending(context: Context, pending: Boolean) {
        prefs(context).edit()
            .putBoolean(SLEEP_STALE_RECOVERY_PENDING, pending)
            .commit()
    }

    fun isStaleRecoveryPending(context: Context): Boolean =
        prefs(context).getBoolean(SLEEP_STALE_RECOVERY_PENDING, false)

    fun isStaleSleepSession(context: Context, now: Long): Boolean {
        val active = getActiveSleepSession(context) ?: return false
        return now - active.startTime >= 18 * 60 * 60 * 1000L
    }

    fun markEstimatedWake(context: Context, estimatedWakeTime: Long, source: String) {
        prefs(context).edit()
            .putLong(SLEEP_ESTIMATED_WAKE_TIME, estimatedWakeTime)
            .putString(SLEEP_ESTIMATED_WAKE_SOURCE, source)
            .commit()
    }

    fun clearActiveSession(context: Context) {
        prefs(context).edit()
            .remove(SLEEP_ACTIVE_SESSION_ID)
            .remove(SLEEP_ONSET_PROBABILITY)
            .remove(SLEEP_WAKE_PROMPT_SESSION_ID)
            .remove(SLEEP_WAKE_PROMPT_SHOWN_AT)
            .remove(SLEEP_WAKE_PROMPT_SOURCE)
            .remove(SLEEP_WAKE_PROMPT_DEFER_UNTIL)
            .commit()
    }

    // ---------------- SAVE COMPLETED SLEEP RECORD ----------------

    fun saveSleepRecord(
        context: Context,
        startTime: Long,
        endTime: Long,
        probability: Int
    ): Boolean {
        return synchronized(this) {
            saveSleepRecordLocked(context, startTime, endTime, probability)
        }
    }

    private fun saveSleepRecordLocked(
        context: Context,
        startTime: Long,
        endTime: Long,
        probability: Int
    ): Boolean {
        if (startTime <= 0L || endTime <= startTime) {
            return false
        }

        val history = getSleepHistory(context)

        if (historyContainsRecord(context, startTime, endTime, probability)) {
            return true
        }

        val record = JSONObject().apply {
            put("startTime", startTime)
            put("endTime", endTime)
            put("duration", endTime - startTime)
            put("probability", probability.coerceIn(0, 100))
        }

        history.put(record)

        return prefs(context).edit()
            .putString(SLEEP_HISTORY_KEY, history.toString())
            .commit()
    }

    private fun historyContainsRecord(
        context: Context,
        startTime: Long,
        endTime: Long,
        probability: Int
    ): Boolean {
        val history = getSleepHistory(context)

        for (i in 0 until history.length()) {
            val item = history.optJSONObject(i) ?: continue

            if (
                item.optLong("startTime", 0L) == startTime &&
                item.optLong("endTime", 0L) == endTime &&
                item.optInt("probability", 0) == probability.coerceIn(0, 100)
            ) {
                return true
            }
        }

        return false
    }

    // ---------------- GET SLEEP HISTORY ----------------

    fun getSleepRecords(context: Context): List<SleepRecord> {
        val history = getSleepHistory(context)
        val records = mutableListOf<SleepRecord>()

        for (i in 0 until history.length()) {
            val item = history.optJSONObject(i) ?: continue
            val startTime = item.optLong("startTime", 0L)
            val endTime = item.optLong("endTime", 0L)
            val duration = item.optLong("duration", endTime - startTime)

            if (startTime > 0L && endTime > startTime && duration > 0L) {
                records.add(
                    SleepRecord(
                        startTime = startTime,
                        endTime = endTime,
                        duration = duration,
                        probability = item.optInt("probability", 0)
                    )
                )
            }
        }

        return records
    }

    fun registerHistoryListener(
        context: Context,
        listener: SharedPreferences.OnSharedPreferenceChangeListener
    ) {
        prefs(context).registerOnSharedPreferenceChangeListener(listener)
    }

    fun unregisterHistoryListener(
        context: Context,
        listener: SharedPreferences.OnSharedPreferenceChangeListener
    ) {
        prefs(context).unregisterOnSharedPreferenceChangeListener(listener)
    }

    fun getSleepHistory(context: Context): JSONArray {
        val savedHistory =
            prefs(context).getString(SLEEP_HISTORY_KEY, "[]")
                ?: "[]"

        return try {
            JSONArray(savedHistory)
        } catch (_: Exception) {
            JSONArray()
        }
    }

    // ---------------- AVERAGE SLEEP DURATION ----------------

    fun getAverageSleepDuration(context: Context): Long {
        val history = getSleepHistory(context)

        if (history.length() == 0) return 0L

        var totalDuration = 0L
        var validRecords = 0

        for (i in 0 until history.length()) {
            val duration = history
                .getJSONObject(i)
                .optLong("duration", 0L)

            if (duration > 0L) {
                totalDuration += duration
                validRecords++
            }
        }

        return if (validRecords > 0) {
            totalDuration / validRecords
        } else {
            0L
        }
    }
}
