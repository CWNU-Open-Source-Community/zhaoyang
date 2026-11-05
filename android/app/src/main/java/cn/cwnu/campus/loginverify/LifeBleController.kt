package cn.cwnu.campus.loginverify

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothStatusCodes
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.location.LocationManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.CancellableContinuation
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

internal enum class BlePhase { IDLE, PERMISSION_NEEDED, UNAVAILABLE, SEARCHING, CONNECTING, CONNECTED, DISCOVERING, SERVICES_DISCOVERED, FAILED, DISCONNECTED }
internal data class GattCharacteristicInfo(val uuid: String, val properties: Int)
internal data class GattServiceInfo(val uuid: String, val characteristics: List<GattCharacteristicInfo>)
internal data class LifeBleState(val phase: BlePhase = BlePhase.IDLE, val message: String = "识别设备码后，可搜索并连接此设备。", val services: List<GattServiceInfo> = emptyList()) {
    val active get() = phase in setOf(BlePhase.SEARCHING, BlePhase.CONNECTING, BlePhase.CONNECTED, BlePhase.DISCOVERING, BlePhase.SERVICES_DISCOVERED)
}

/** Scans the QR's exact address; KL protocol uses only the checked FF00/FF01/FF02 service. */
@SuppressLint("MissingPermission")
internal class LifeBleController(private val context: Context) {
    private val handler = Handler(Looper.getMainLooper())
    private val mutableState = MutableStateFlow(LifeBleState())
    val state = mutableState.asStateFlow()
    private var generation = 0
    private var scan: ScanCallback? = null
    private var gatt: BluetoothGatt? = null
    private var deadline: Runnable? = null
    private var ready = false
    private var notifyContinuation: CancellableContinuation<Unit>? = null
    private var responseContinuation: CancellableContinuation<XiaodingProtocol.Frame>? = null
    private var expectedCommand = -1
    private var chunks: List<ByteArray> = emptyList()
    private var chunkIndex = 0
    private val decoder = XiaodingProtocol.Decoder()
    private var completion = XiaodingProtocol.CompletionGate()
    private val adapter get() = (context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter

    fun requiredPermissions(): Array<String> = if (Build.VERSION.SDK_INT >= 31)
        arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
    else arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
    fun missingPermissions() = requiredPermissions().filter { ContextCompat.checkSelfPermission(context, it) != PackageManager.PERMISSION_GRANTED }.toTypedArray()
    fun permissionResult() {
        if (missingPermissions().isEmpty()) mutableState.value = LifeBleState(message = "蓝牙权限已就绪，请点击“搜索并连接此设备”。")
        else mutableState.value = LifeBleState(BlePhase.PERMISSION_NEEDED, "需要蓝牙权限；Android 6–11 还需定位权限。可在系统应用权限中授权后重试。")
    }

    fun connect(target: LifeDevice) {
        release()
        if (target.provider != LifeProvider.XIAODING) return
        if (missingPermissions().isNotEmpty()) {
            mutableState.value = LifeBleState(BlePhase.PERMISSION_NEEDED, "需要允许蓝牙权限后才能搜索所选设备。")
            return
        }
        val current = generation
        try {
            val bluetooth = adapter
            if (bluetooth == null || !context.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)) {
                mutableState.value = LifeBleState(BlePhase.UNAVAILABLE, "此手机没有可用的低功耗蓝牙。")
                return
            }
            if (!bluetooth.isEnabled) {
                mutableState.value = LifeBleState(BlePhase.UNAVAILABLE, "蓝牙未开启，请在系统中开启后重试。")
                return
            }
            if (Build.VERSION.SDK_INT < 31) {
                val location = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
                if (!location.isProviderEnabled(LocationManager.GPS_PROVIDER) && !location.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                    mutableState.value = LifeBleState(BlePhase.UNAVAILABLE, "Android 6–11 搜索蓝牙设备需要开启系统定位服务。")
                    return
                }
            }
            val scanner = bluetooth.bluetoothLeScanner ?: run {
                mutableState.value = LifeBleState(BlePhase.UNAVAILABLE, "蓝牙扫描器不可用，请检查系统蓝牙设置。")
                return
            }
            val callback = object : ScanCallback() {
                override fun onScanResult(callbackType: Int, result: ScanResult) {
                    handler.post {
                        if (current != generation || mutableState.value.phase != BlePhase.SEARCHING) return@post
                        try {
                            if (result.device.address != target.mac) return@post
                            stopScan()
                            clearDeadline()
                            mutableState.value = LifeBleState(BlePhase.CONNECTING, "已发现所选设备，正在建立蓝牙连接…")
                            gatt = result.device.connectGatt(context, false, callback(current), BluetoothDevice.TRANSPORT_LE)
                            if (gatt == null) fail("设备未能建立蓝牙连接。")
                            else timeout(current, 15_000, "蓝牙连接超时，请靠近设备后重试。")
                        } catch (_: SecurityException) { fail("蓝牙权限已被撤销，请重新授权。") }
                        catch (_: RuntimeException) { fail("设备未能建立蓝牙连接，请重试。") }
                    }
                }
                override fun onScanFailed(errorCode: Int) { handler.post {
                    if (current == generation) fail("蓝牙搜索失败（$errorCode），请稍后重试。")
                } }
            }
            scan = callback
            mutableState.value = LifeBleState(BlePhase.SEARCHING, "正在搜索 ${target.mac}，最多等待 15 秒…")
            scanner.startScan(listOf(ScanFilter.Builder().setDeviceAddress(target.mac).build()), ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), callback)
            timeout(current, 15_000, "未发现所选设备。请靠近设备、确认其可用后重试；设备若使用变化的蓝牙地址，需要厂商协议支持。")
        } catch (_: SecurityException) { fail("蓝牙权限已被撤销，请重新授权。") }
        catch (_: RuntimeException) { fail("蓝牙搜索未能启动，请检查系统设置后重试。") }
    }

    private fun callback(current: Int) = object : BluetoothGattCallback() {
        override fun onConnectionStateChange(connection: BluetoothGatt, status: Int, newState: Int) { handler.post {
            if (current != generation || connection !== gatt) return@post
            if (status == BluetoothGatt.GATT_SUCCESS && newState == BluetoothProfile.STATE_CONNECTED) {
                if (mutableState.value.phase != BlePhase.CONNECTING) return@post
                clearDeadline()
                mutableState.value = LifeBleState(BlePhase.CONNECTED, "蓝牙已连接，正在准备设备服务。")
            } else if (newState == BluetoothProfile.STATE_DISCONNECTED || status != BluetoothGatt.GATT_SUCCESS) {
                release()
                mutableState.value = LifeBleState(BlePhase.DISCONNECTED, if (status == BluetoothGatt.GATT_SUCCESS) "设备已断开连接。" else "蓝牙连接中断（$status），请重试。")
            }
        } }
        override fun onServicesDiscovered(connection: BluetoothGatt, status: Int) { handler.post {
            if (current != generation || connection !== gatt || mutableState.value.phase != BlePhase.DISCOVERING) return@post
            clearDeadline()
            if (status != BluetoothGatt.GATT_SUCCESS) { fail("服务发现失败（$status），连接已关闭。请重试。"); return@post }
            try {
                val services = connection.services.map { service -> GattServiceInfo(service.uuid.toString(), service.characteristics.map {
                    GattCharacteristicInfo(it.uuid.toString(), it.properties)
                }) }
                mutableState.value = LifeBleState(BlePhase.SERVICES_DISCOVERED, "已发现 ${services.size} 项 GATT 服务，可检查校钉设备状态。", services)
            } catch (_: SecurityException) { fail("蓝牙权限已被撤销，连接已关闭。") }
        } }
        override fun onDescriptorWrite(connection: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) { handler.post {
            if (current != generation || connection !== gatt || descriptor.uuid != XiaodingProtocol.CCCD || descriptor.characteristic.uuid != XiaodingProtocol.NOTIFY) return@post
            val pending = notifyContinuation ?: return@post
            notifyContinuation = null
            if (status == BluetoothGatt.GATT_SUCCESS) { ready = true; if (pending.isActive) pending.resume(Unit) }
            else if (pending.isActive) pending.resumeWithException(IllegalStateException("设备通知启用失败（$status）"))
        } }
        @Deprecated("Used for Android 6–12")
        override fun onCharacteristicChanged(connection: BluetoothGatt, characteristic: BluetoothGattCharacteristic) {
            @Suppress("DEPRECATION") val value = characteristic.value?.copyOf() ?: return
            receive(current, connection, characteristic.uuid, value)
        }
        override fun onCharacteristicChanged(connection: BluetoothGatt, characteristic: BluetoothGattCharacteristic, value: ByteArray) {
            receive(current, connection, characteristic.uuid, value.copyOf())
        }
        override fun onCharacteristicWrite(connection: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int) { handler.post {
            if (current != generation || connection !== gatt || characteristic.uuid != XiaodingProtocol.WRITE || responseContinuation == null) return@post
            if (status != BluetoothGatt.GATT_SUCCESS) { fail("设备指令写入失败（$status），结果待确认。"); return@post }
            if (chunkIndex < chunks.size) handler.postDelayed({ if (current == generation) writeNextChunk() }, 20)
            else { completion.writesFinished(); finishPacket() }
        } }
    }

    private fun receive(current: Int, connection: BluetoothGatt, uuid: java.util.UUID, bytes: ByteArray) { handler.post {
        if (current != generation || connection !== gatt || uuid != XiaodingProtocol.NOTIFY || !ready) return@post
        try {
            for (frame in decoder.append(bytes)) {
                val pending = responseContinuation
                if (pending != null && frame.command == expectedCommand && chunkIndex == chunks.size) {
                    completion.received(frame)
                    finishPacket()
                }
            }
        } catch (_: IllegalArgumentException) { fail("设备响应校验失败，连接已关闭，操作结果待确认。") }
    } }
    private fun finishPacket() {
        val pending = responseContinuation ?: return
        val frame = completion.takeReady() ?: return
        responseContinuation = null; expectedCommand = -1; chunks = emptyList(); chunkIndex = 0
        if (pending.isActive) pending.resume(frame)
    }

    suspend fun prepare(target: LifeDevice) {
        try {
            withTimeout(45_000) {
                connect(target)
                val connected = state.first { it.phase !in setOf(BlePhase.SEARCHING, BlePhase.CONNECTING) }
                check(connected.phase == BlePhase.CONNECTED) { connected.message }
                discoverServices()
                val discovered = state.first { it.phase != BlePhase.DISCOVERING }
                check(discovered.phase == BlePhase.SERVICES_DISCOVERED) { discovered.message }
                val connection = checkNotNull(gatt)
                val service = checkNotNull(connection.getService(XiaodingProtocol.SERVICE)) { "此设备没有校钉 KL FF00 服务" }
                val notifications = checkNotNull(service.getCharacteristic(XiaodingProtocol.NOTIFY)) { "缺少校钉通知特征 FF01" }
                val write = checkNotNull(service.getCharacteristic(XiaodingProtocol.WRITE)) { "缺少校钉写入特征 FF02" }
                check(notifications.properties and BluetoothGattCharacteristic.PROPERTY_NOTIFY != 0 && write.properties and BluetoothGattCharacteristic.PROPERTY_WRITE != 0) { "设备特征属性与已核对协议不一致" }
                val cccd = checkNotNull(notifications.getDescriptor(XiaodingProtocol.CCCD)) { "缺少校钉通知描述符" }
                check(connection.setCharacteristicNotification(notifications, true)) { "无法订阅校钉设备响应" }
                suspendCancellableCoroutine<Unit> { continuation ->
                    notifyContinuation = continuation
                    val accepted = if (Build.VERSION.SDK_INT >= 33) connection.writeDescriptor(cccd, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) == BluetoothStatusCodes.SUCCESS
                    else {
                        @Suppress("DEPRECATION")
                        cccd.value = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                        @Suppress("DEPRECATION") connection.writeDescriptor(cccd)
                    }
                    if (!accepted) { notifyContinuation = null; continuation.resumeWithException(IllegalStateException("设备拒绝启用通知")) }
                }
            }
        } catch (failure: Exception) { disconnect("设备协议准备失败，连接已关闭。"); throw failure }
    }

    /** One command at a time, no retry of control writes. Timeout always releases the connection. */
    suspend fun exchange(wire: ByteArray): XiaodingProtocol.Frame {
        check(ready && gatt != null && responseContinuation == null) { "请先连接并检查所选设备" }
        val command = XiaodingProtocol.decode(wire).command
        return try {
            withTimeout(8_000) {
                suspendCancellableCoroutine { continuation ->
                    decoder.reset(); completion = XiaodingProtocol.CompletionGate(); expectedCommand = command; responseContinuation = continuation
                    chunks = wire.toList().chunked(20).map { it.toByteArray() }; chunkIndex = 0
                    writeNextChunk()
                }
            }
        } catch (failure: Exception) { disconnect("设备操作超时或中断，结果待确认。请重新连接检查。"); throw failure }
    }
    private fun writeNextChunk() {
        if (chunkIndex >= chunks.size || responseContinuation == null) return
        try {
            val connection = checkNotNull(gatt)
            val characteristic = checkNotNull(connection.getService(XiaodingProtocol.SERVICE)?.getCharacteristic(XiaodingProtocol.WRITE))
            val chunk = chunks[chunkIndex++]
            val accepted = if (Build.VERSION.SDK_INT >= 33) connection.writeCharacteristic(characteristic, chunk, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) == BluetoothStatusCodes.SUCCESS
            else {
                characteristic.writeType = BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
                @Suppress("DEPRECATION")
                characteristic.value = chunk
                @Suppress("DEPRECATION") connection.writeCharacteristic(characteristic)
            }
            if (!accepted) fail("设备拒绝指令写入，操作结果待确认。")
        } catch (_: RuntimeException) { fail("蓝牙指令无法发送，结果待确认。") }
    }

    fun discoverServices() {
        val connection = gatt ?: return
        if (mutableState.value.phase != BlePhase.CONNECTED) return
        try {
            mutableState.value = LifeBleState(BlePhase.DISCOVERING, "蓝牙已连接，正在发现服务…")
            if (!connection.discoverServices()) fail("设备未接受服务发现，连接已关闭。")
            else timeout(generation, 12_000, "服务发现超时，连接已关闭。请重试。")
        } catch (_: SecurityException) { fail("蓝牙权限已被撤销，连接已关闭。") }
    }
    fun disconnect(message: String = "连接已取消。") {
        val wasActive = mutableState.value.active
        release()
        if (wasActive) mutableState.value = LifeBleState(BlePhase.DISCONNECTED, message)
    }
    private fun fail(message: String) { release(); mutableState.value = LifeBleState(BlePhase.FAILED, message) }
    private fun timeout(current: Int, millis: Long, message: String) {
        clearDeadline()
        deadline = Runnable { if (current == generation) fail(message) }.also { handler.postDelayed(it, millis) }
    }
    private fun clearDeadline() { deadline?.let(handler::removeCallbacks); deadline = null }
    private fun stopScan() {
        val active = scan; scan = null
        if (active != null) try { adapter?.bluetoothLeScanner?.stopScan(active) } catch (_: RuntimeException) { }
    }
    private fun release() {
        generation++
        ready = false; decoder.reset(); completion = XiaodingProtocol.CompletionGate(); chunks = emptyList(); chunkIndex = 0; expectedCommand = -1
        val waitingNotify = notifyContinuation; notifyContinuation = null
        val waitingResponse = responseContinuation; responseContinuation = null
        val reason = IllegalStateException("蓝牙连接已关闭，设备操作结果需重新检查")
        if (waitingNotify?.isActive == true) waitingNotify.resumeWithException(reason)
        if (waitingResponse?.isActive == true) waitingResponse.resumeWithException(reason)
        clearDeadline()
        stopScan()
        val connection = gatt; gatt = null
        if (connection != null) {
            try { connection.disconnect() } catch (_: RuntimeException) { }
            try { connection.close() } catch (_: RuntimeException) { }
        }
    }
}
