package com.healthdrift.ai.steps

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

@CapacitorPlugin(
    name = "StepCounter",
    permissions = [
        Permission(
            strings = [Manifest.permission.ACTIVITY_RECOGNITION],
            alias = "activityRecognition"
        ),
        Permission(
            strings = [Manifest.permission.POST_NOTIFICATIONS],
            alias = "notifications"
        ),
    ]
)
class StepCounterPlugin : Plugin() {

    private val pendingCalls = ConcurrentHashMap<String, PluginCall>()
    private val pendingTimeouts = ConcurrentHashMap<String, Runnable>()
    private val timeoutHandler = Handler(Looper.getMainLooper())

    private val updateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == StepTrackingService.ACTION_RESULT) {
                handleServiceResult(intent)
                return
            }
            if (intent?.action != StepTrackingService.ACTION_STEP_UPDATE) {
                return
            }
            notifyListeners(
                "stepUpdate",
                JSObject()
                    .put(
                        "todaySteps",
                        intent.getLongExtra(StepTrackingService.EXTRA_TODAY_STEPS, 0L)
                    )
                    .put(
                        "tracking",
                        intent.getBooleanExtra(StepTrackingService.EXTRA_TRACKING, false)
                    )
            )
        }
    }

    override fun load() {
        super.load()
        val filter = IntentFilter(StepTrackingService.ACTION_STEP_UPDATE)
        filter.addAction(StepTrackingService.ACTION_RESULT)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.registerReceiver(updateReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            context.registerReceiver(updateReceiver, filter)
        }
    }

    override fun handleOnDestroy() {
        pendingCalls.values.forEach { it.reject("Step tracking plugin was destroyed") }
        pendingCalls.clear()
        pendingTimeouts.values.forEach(timeoutHandler::removeCallbacks)
        pendingTimeouts.clear()
        context.unregisterReceiver(updateReceiver)
        super.handleOnDestroy()
    }

    @PluginMethod
    fun checkSensorAvailability(call: PluginCall) {
        val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
        val counterAvailable = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null
        val detectorAvailable = sensorManager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR) != null
        call.resolve(
            JSObject()
                .put("stepCounter", counterAvailable)
                .put("stepDetector", detectorAvailable)
                .put("available", counterAvailable || detectorAvailable)
                .put("preferredSensor", if (counterAvailable) "counter" else if (detectorAvailable) "detector" else null)
        )
    }

    @PluginMethod
    fun requestStepPermissions(call: PluginCall) {
        if (
            Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
            getPermissionState("activityRecognition") == PermissionState.GRANTED
        ) {
            requestNotificationPermissionIfNeeded(call)
            return
        }
        requestPermissionForAlias("activityRecognition", call, "activityPermissionResult")
    }

    @PermissionCallback
    private fun activityPermissionResult(call: PluginCall) {
        requestNotificationPermissionIfNeeded(call)
    }

    @PermissionCallback
    private fun notificationPermissionResult(call: PluginCall) {
        call.resolve(permissionResult())
    }

    @PluginMethod
    fun startTracking(call: PluginCall) {
        if (!hasActivityRecognitionPermission()) {
            call.reject("Activity recognition permission is required")
            return
        }
        if (!hasAvailableSensor()) {
            call.reject("No step counter or step detector sensor is available")
            return
        }

        val requestId = UUID.randomUUID().toString()
        trackPendingCall(requestId, call, "start")
        val intent = Intent(context, StepTrackingService::class.java)
            .setAction(StepTrackingService.ACTION_START)
            .putExtra(StepTrackingService.EXTRA_REQUEST_ID, requestId)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        } catch (error: SecurityException) {
            clearPendingCall(requestId)
            call.reject("Unable to start step tracking: foreground-service permission was denied", error)
        } catch (error: IllegalStateException) {
            clearPendingCall(requestId)
            call.reject("Unable to start step tracking from the current app state", error)
        } catch (error: IllegalArgumentException) {
            clearPendingCall(requestId)
            call.reject("Step tracking service is not available", error)
        } catch (error: RuntimeException) {
            clearPendingCall(requestId)
            call.reject("Unable to start step tracking", error)
        }
    }

    @PluginMethod
    fun stopTracking(call: PluginCall) {
        if (!preferences().getBoolean(StepTrackingService.KEY_TRACKING, false)) {
            call.resolve(getTrackingStatusObject())
            return
        }

        val requestId = UUID.randomUUID().toString()
        trackPendingCall(requestId, call, "stop")
        val intent = Intent(context, StepTrackingService::class.java)
            .setAction(StepTrackingService.ACTION_STOP)
            .putExtra(StepTrackingService.EXTRA_REQUEST_ID, requestId)
        try {
            context.startService(intent)
        } catch (error: SecurityException) {
            clearPendingCall(requestId)
            call.reject("Unable to stop step tracking: service permission was denied", error)
        } catch (error: IllegalStateException) {
            clearPendingCall(requestId)
            call.reject("Unable to stop step tracking from the current app state", error)
        } catch (error: IllegalArgumentException) {
            clearPendingCall(requestId)
            call.reject("Step tracking service is not available", error)
        } catch (error: RuntimeException) {
            clearPendingCall(requestId)
            call.reject("Unable to stop step tracking", error)
        }
    }

    @PluginMethod
    fun getTodaySteps(call: PluginCall) {
        call.resolve(JSObject().put("todaySteps", todaySteps()))
    }

    @PluginMethod
    fun getTrackingStatus(call: PluginCall) {
        call.resolve(getTrackingStatusObject())
    }

    @PluginMethod
    fun getStepHistory(call: PluginCall) {
        val history = JSArray()
        val calendar = Calendar.getInstance()
        repeat(HISTORY_DAYS) {
            val date = dateFormat().format(calendar.time)
            val entry = JSObject()
                .put("date", date)
                .put(
                    "steps",
                    if (preferences().contains(historyKey(date))) {
                        preferences().getLong(historyKey(date), 0L)
                    } else {
                        org.json.JSONObject.NULL
                    }
                )
            history.put(entry)
            calendar.add(Calendar.DAY_OF_YEAR, -1)
        }
        call.resolve(JSObject().put("history", history))
    }

    private fun hasAvailableSensor(): Boolean {
        val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
        return sensorManager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null ||
            sensorManager.getDefaultSensor(Sensor.TYPE_STEP_DETECTOR) != null
    }

    private fun hasActivityRecognitionPermission(): Boolean {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.ACTIVITY_RECOGNITION
            ) == PackageManager.PERMISSION_GRANTED
    }

    private fun requestNotificationPermissionIfNeeded(call: PluginCall) {
        if (
            Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            getPermissionState("notifications") == PermissionState.GRANTED
        ) {
            call.resolve(permissionResult())
            return
        }
        requestPermissionForAlias("notifications", call, "notificationPermissionResult")
    }

    private fun permissionResult(): JSObject {
        val notificationsGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        return JSObject()
            .put("activityRecognitionGranted", hasActivityRecognitionPermission())
            .put("notificationsGranted", notificationsGranted)
    }

    private fun handleServiceResult(intent: Intent) {
        val requestId = intent.getStringExtra(StepTrackingService.EXTRA_REQUEST_ID) ?: return
        val call = pendingCalls.remove(requestId) ?: return
        pendingTimeouts.remove(requestId)?.let(timeoutHandler::removeCallbacks)
        if (intent.getBooleanExtra(StepTrackingService.EXTRA_SUCCESS, false)) {
            call.resolve(getTrackingStatusObject())
        } else {
            call.reject(
                intent.getStringExtra(StepTrackingService.EXTRA_ERROR)
                    ?: "Step tracking service failed"
            )
        }
    }

    private fun trackPendingCall(requestId: String, call: PluginCall, operation: String) {
        pendingCalls[requestId] = call
        val timeout = Runnable {
            val pendingCall = pendingCalls.remove(requestId) ?: return@Runnable
            pendingTimeouts.remove(requestId)
            pendingCall.reject("Timed out waiting for step tracking service to $operation")
        }
        pendingTimeouts[requestId] = timeout
        timeoutHandler.postDelayed(timeout, OPERATION_TIMEOUT_MS)
    }

    private fun clearPendingCall(requestId: String) {
        pendingCalls.remove(requestId)
        pendingTimeouts.remove(requestId)?.let(timeoutHandler::removeCallbacks)
    }

    private fun preferences() =
        context.getSharedPreferences(StepTrackingService.PREFERENCES_NAME, Context.MODE_PRIVATE)

    private fun dateFormat() = SimpleDateFormat("yyyy-MM-dd", Locale.US)

    private fun historyKey(date: String) = "${StepTrackingService.KEY_HISTORY_PREFIX}$date"

    private fun todaySteps(): Long {
        val storedDate = preferences().getString(StepTrackingService.KEY_DATE, null)
        val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        return if (storedDate == today) {
            preferences().getLong(StepTrackingService.KEY_TODAY_STEPS, 0L)
        } else {
            0L
        }
    }

    private fun getTrackingStatusObject(): JSObject {
        return JSObject()
            .put(
                "tracking",
                preferences().getBoolean(StepTrackingService.KEY_TRACKING, false)
            )
            .put("todaySteps", todaySteps())
            .put(
                "sensorMode",
                preferences().getString(StepTrackingService.KEY_SENSOR_MODE, null)
            )
            .put("permissionGranted", hasActivityRecognitionPermission())
            .put("sensorAvailable", hasAvailableSensor())
    }

    companion object {
        private const val HISTORY_DAYS = 7
        private const val OPERATION_TIMEOUT_MS = 15_000L
    }
}
