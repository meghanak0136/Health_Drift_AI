package com.healthdrift.ai.sleep

import android.content.Intent
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "SleepTracker")
class SleepTrackerPlugin : Plugin() {

    @PluginMethod
    fun openTracker(call: PluginCall) {
        startActivityForResult(
            call,
            Intent(context, SleepTrackerActivity::class.java),
            "sleepTrackerActivityResult"
        )
    }

    @PluginMethod
    fun getSleepHistory(call: PluginCall) {
        val records = JSArray()
        SleepPreferences.getSleepRecords(context).forEach { record ->
            records.put(
                JSObject()
                    .put("startTime", record.startTime)
                    .put("endTime", record.endTime)
                    .put("duration", record.duration)
                    .put("probability", record.probability)
            )
        }
        call.resolve(JSObject().put("records", records))
    }

    @ActivityCallback
    private fun sleepTrackerActivityResult(call: PluginCall, result: ActivityResult) {
        call.resolve()
    }
}
