package com.healthdrift.ai.steps

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Build
import android.os.IBinder
import androidx.core.content.ContextCompat
import androidx.core.app.NotificationCompat
import android.content.pm.PackageManager
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class StepTrackingService : Service(), SensorEventListener {

    private lateinit var sensorManager: SensorManager
    private lateinit var preferences: SharedPreferences
    private var registeredSensor: Sensor? = null
    private var sensorMode: SensorMode? = null
    private var intentionalStop = false

    override fun onCreate() {
        super.onCreate()
        preferences = getSharedPreferences(PREFERENCES_NAME, Context.MODE_PRIVATE)
        sensorManager = getSystemService(Context.SENSOR_SERVICE) as SensorManager
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val requestId = intent?.getStringExtra(EXTRA_REQUEST_ID)
        if (intent?.action == ACTION_STOP) {
            stopTracking(requestId)
            return START_NOT_STICKY
        }

        if (intent?.action == ACTION_START || intent == null) {
            startTracking(requestId)
        }

        return START_STICKY
    }

    private fun startTracking(requestId: String?) {
        if (registeredSensor != null) {
            broadcastResult(requestId, true, null)
            return
        }

        val selectedSensor = selectSensor() ?: run {
            failStart(requestId, "No step counter or step detector sensor is available")
            stopSelf()
            return
        }

        val notification = createNotification()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH
                )
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
        } catch (error: SecurityException) {
            failStart(requestId, "Foreground service permission was denied", error)
            stopSelf()
            return
        } catch (error: IllegalStateException) {
            failStart(requestId, "Foreground service could not be started", error)
            stopSelf()
            return
        }

        val registered = try {
            sensorManager.registerListener(
                this,
                selectedSensor,
                SensorManager.SENSOR_DELAY_NORMAL
            )
        } catch (error: RuntimeException) {
            failStart(requestId, "Step sensor registration failed", error)
            stopSelf()
            throw error
        }
        if (!registered) {
            failStart(requestId, "Step sensor registration was rejected")
            stopSelf()
            return
        }

        val selectedMode = sensorModeFor(selectedSensor)
        val previousMode = preferences.getString(KEY_SENSOR_MODE, null)
        val editor = preferences.edit()
        if (previousMode != selectedMode.name) {
            editor.remove(KEY_LAST_COUNTER)
        }

        registeredSensor = selectedSensor
        sensorMode = selectedMode
        editor
            .putBoolean(KEY_TRACKING, true)
            .putString(KEY_SENSOR_MODE, sensorMode?.name)
            .apply()
        updateNotification()
        broadcastUpdate()
        broadcastResult(requestId, true, null)
    }

    private fun stopTracking(requestId: String?) {
        intentionalStop = true
        if (::sensorManager.isInitialized) {
            sensorManager.unregisterListener(this)
        }
        registeredSensor = null
        sensorMode = null
        markTrackingStopped()
        stopForeground(Service.STOP_FOREGROUND_REMOVE)
        broadcastResult(requestId, true, null)
        broadcastUpdate()
        stopSelf()
    }

    private fun failStart(requestId: String?, message: String, error: Throwable? = null) {
        if (::sensorManager.isInitialized) {
            sensorManager.unregisterListener(this)
        }
        registeredSensor = null
        sensorMode = null
        markTrackingStopped()
        stopForeground(Service.STOP_FOREGROUND_REMOVE)
        broadcastResult(requestId, false, message)
        if (error != null) {
            android.util.Log.e(TAG, message, error)
        }
    }

    private fun markTrackingStopped() {
        preferences.edit()
            .putBoolean(KEY_TRACKING, false)
            .remove(KEY_SENSOR_MODE)
            .apply()
    }

    private fun selectSensor(): Sensor? {
        val counter = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)
        if (counter != null) {
            return counter
        }
        return sensorManager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR)
    }

    private fun sensorModeFor(sensor: Sensor): SensorMode {
        return if (sensor.type == Sensor.TYPE_STEP_COUNTER) {
            SensorMode.COUNTER
        } else {
            SensorMode.DETECTOR
        }
    }

    override fun onSensorChanged(event: SensorEvent?) {
        val currentEvent = event ?: return
        val mode = sensorMode ?: return
        val today = currentDate()
        val storedDate = preferences.getString(KEY_DATE, null)
        val editor = preferences.edit()
        var todaySteps = if (storedDate == today) {
            preferences.getLong(KEY_TODAY_STEPS, 0L)
        } else {
            0L
        }

        if (mode == SensorMode.COUNTER) {
            val currentCounter = currentEvent.values.firstOrNull()?.toDouble() ?: return
            val previousMode = preferences.getString(KEY_SENSOR_MODE, null)
            val previousCounter = preferences.getFloat(KEY_LAST_COUNTER, Float.NaN).toDouble()
            val dateRolledOver = storedDate != null && storedDate != today

            if (
                !dateRolledOver &&
                previousMode == SensorMode.COUNTER.name &&
                !previousCounter.isNaN()
            ) {
                val delta = currentCounter - previousCounter
                if (delta >= 0.0) {
                    todaySteps += delta.toLong()
                }
            }

            // The first counter reading after midnight is the new day's baseline.
            editor.putFloat(KEY_LAST_COUNTER, currentCounter.toFloat())
        } else {
            todaySteps += 1L
        }

        editor.putString(KEY_DATE, today)
            .putLong(KEY_TODAY_STEPS, todaySteps.coerceAtLeast(0L))
            .putLong("$KEY_HISTORY_PREFIX$today", todaySteps.coerceAtLeast(0L))
            .apply()

        updateNotification()
        notifyMilestoneIfNeeded(todaySteps, today)
        broadcastUpdate()
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    override fun onDestroy() {
        if (::sensorManager.isInitialized) {
            sensorManager.unregisterListener(this)
        }
        registeredSensor = null
        sensorMode = null
        if (!intentionalStop) {
            markTrackingStopped()
            broadcastUpdate()
        }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun currentDate(): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

    private fun createNotification(): Notification {
        createNotificationChannel()
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_directions)
            .setContentTitle("Health Drift AI")
            .setContentText("Step tracking is active")
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun updateNotification() {
        if (!preferences.getBoolean(KEY_TRACKING, false)) {
            return
        }
        val manager = getSystemService(NotificationManager::class.java)
        manager.notify(NOTIFICATION_ID, createNotification())
    }

    private fun notifyMilestoneIfNeeded(todaySteps: Long, date: String) {
        val crossedMilestones = MILESTONES.filter { todaySteps >= it }
            .filterNot { preferences.getBoolean("$KEY_MILESTONE_PREFIX${date}_$it", false) }
        if (crossedMilestones.isEmpty() || !notificationsGranted()) {
            return
        }

        createMilestoneChannel()
        val manager = getSystemService(NotificationManager::class.java)
        val editor = preferences.edit()
        crossedMilestones.forEach { milestone ->
            val notification = NotificationCompat.Builder(this, MILESTONE_CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_menu_directions)
                .setContentTitle("Health Drift AI")
                .setContentText("You reached a step milestone today.")
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .build()
            manager.notify(milestone.toInt(), notification)
            editor.putBoolean("$KEY_MILESTONE_PREFIX${date}_$milestone", true)
        }
        editor.apply()
    }

    private fun notificationsGranted(): Boolean {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(
                this,
                android.Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
    }

    private fun createMilestoneChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return
        }
        val channel = NotificationChannel(
            MILESTONE_CHANNEL_ID,
            "Step Milestones",
            NotificationManager.IMPORTANCE_DEFAULT
        )
        channel.description = "Step tracking milestone notifications"
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return
        }
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Step Tracking",
            NotificationManager.IMPORTANCE_LOW
        )
        channel.description = "Health Drift AI step tracking"
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    private fun todaySteps(): Long {
        return if (preferences.getString(KEY_DATE, null) == currentDate()) {
            preferences.getLong(KEY_TODAY_STEPS, 0L)
        } else {
            0L
        }
    }

    private fun broadcastUpdate() {
        sendBroadcast(
            Intent(ACTION_STEP_UPDATE)
                .setPackage(packageName)
                .putExtra(EXTRA_TODAY_STEPS, todaySteps())
                .putExtra(EXTRA_TRACKING, preferences.getBoolean(KEY_TRACKING, false))
        )
    }

    private fun broadcastResult(requestId: String?, success: Boolean, error: String?) {
        if (requestId.isNullOrBlank()) {
            return
        }
        val intent = Intent(ACTION_RESULT)
            .setPackage(packageName)
            .putExtra(EXTRA_REQUEST_ID, requestId)
            .putExtra(EXTRA_SUCCESS, success)
        if (error != null) {
            intent.putExtra(EXTRA_ERROR, error)
        }
        sendBroadcast(intent)
    }

    enum class SensorMode {
        COUNTER,
        DETECTOR
    }

    companion object {
        private const val TAG = "StepTrackingService"
        const val ACTION_START = "com.healthdrift.ai.steps.START"
        const val ACTION_STOP = "com.healthdrift.ai.steps.STOP"
        const val ACTION_STEP_UPDATE = "com.healthdrift.ai.steps.UPDATE"
        const val ACTION_RESULT = "com.healthdrift.ai.steps.RESULT"
        const val EXTRA_REQUEST_ID = "requestId"
        const val EXTRA_SUCCESS = "success"
        const val EXTRA_ERROR = "error"
        const val EXTRA_TODAY_STEPS = "todaySteps"
        const val EXTRA_TRACKING = "tracking"
        const val PREFERENCES_NAME = "step_tracking"
        const val KEY_TRACKING = "tracking"
        const val KEY_SENSOR_MODE = "sensorMode"
        const val KEY_LAST_COUNTER = "lastCounter"
        const val KEY_TODAY_STEPS = "todaySteps"
        const val KEY_DATE = "date"
        const val KEY_HISTORY_PREFIX = "history_"
        private const val KEY_MILESTONE_PREFIX = "milestone_"
        const val CHANNEL_ID = "step_tracking_service"
        private const val MILESTONE_CHANNEL_ID = "step_tracking_milestones"
        const val NOTIFICATION_ID = 6002
        private val MILESTONES = listOf(2500L, 5000L, 7500L, 10000L)
    }
}
