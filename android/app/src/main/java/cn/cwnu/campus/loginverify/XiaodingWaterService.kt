package cn.cwnu.campus.loginverify

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/** Started only by the user's start action. Never sticky and never restores a valve command. */
class XiaodingWaterService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val coordinator = XiaodingCoordinator.currentInstance()
        if (coordinator == null || coordinator.state.value.journal?.step in setOf(null, WaterStep.COMPLETE)) {
            stopSelf(); return START_NOT_STICKY
        }
        val notification = notification(this, coordinator.state.value.journal)
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
        else startForeground(NOTIFICATION_ID, notification)
        if (intent?.action == ACTION_STOP) coordinator.stop()
        return START_NOT_STICKY
    }
    override fun onDestroy() { XiaodingCoordinator.currentInstance()?.serviceDestroyed(); super.onDestroy() }
    companion object {
        private const val CHANNEL = "xiaoding-water"
        private const val NOTIFICATION_ID = 4221
        private const val ACTION_STOP = "cn.cwnu.campus.loginverify.STOP_OWN_WATER"
        private fun notification(context: Context, journal: WaterJournal?): Notification {
            val manager = context.getSystemService(NotificationManager::class.java)
            if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(NotificationChannel(CHANNEL, "校钉当前用水", NotificationManager.IMPORTANCE_LOW))
            val activity = Intent(context, MainActivity::class.java).apply { action = Intent.ACTION_VIEW; data = android.net.Uri.Builder().scheme("cwnu").authority("life").path("/device").appendQueryParameter("code", journal?.code.orEmpty()).build() }
            val open = PendingIntent.getActivity(context, 0, activity, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val stop = PendingIntent.getService(context, 1, Intent(context, XiaodingWaterService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, CHANNEL) else {
                @Suppress("DEPRECATION") Notification.Builder(context)
            }
            return builder.setSmallIcon(cn.cwnu.campus.loginverify.R.drawable.ic_launcher).setContentTitle("校钉用水 · ${journal?.step?.let(::stepLabel) ?: "请核对"}")
                .setContentText("点此返回当前设备。断开蓝牙不代表已停水。")
                .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true)
                .addAction(Notification.Action.Builder(null, "停止本人用水", stop).build()).build()
        }
        internal fun refresh(context: Context, journal: WaterJournal?) {
            if (journal == null || journal.step == WaterStep.COMPLETE) return
            val manager = context.getSystemService(NotificationManager::class.java)
            if (Build.VERSION.SDK_INT < 33 || androidx.core.content.ContextCompat.checkSelfPermission(context, android.Manifest.permission.POST_NOTIFICATIONS) == android.content.pm.PackageManager.PERMISSION_GRANTED)
                manager.notify(NOTIFICATION_ID, notification(context, journal))
        }
        internal fun stepLabel(step: WaterStep): String = when (step) {
            WaterStep.AUTHORIZING -> "平台授信结果待确认"; WaterStep.AUTHORIZED -> "已授权，尚未启动"
            WaterStep.STARTING -> "启动结果待确认"; WaterStep.ACTIVE -> "设备已确认启动"
            WaterStep.STOPPING -> "停水结果待确认"; WaterStep.STOPPED -> "设备已确认停水"
            WaterStep.COLLECTING -> "正在核对设备记录"; WaterStep.AWAIT_SETTLEMENT -> "停水，待确认结算"
            WaterStep.SETTLING -> "平台结算结果待确认"; WaterStep.SETTLED_AWAIT_CLEAR -> "平台已结算，待设备收尾"
            WaterStep.CLEARING -> "设备收尾结果待确认"; WaterStep.COMPLETE -> "本次用水已完成"; WaterStep.UNCERTAIN -> "结果待检查"
        }
    }
}
