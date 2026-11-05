package cn.cwnu.campus.loginverify

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions

@Composable
internal fun LifeScreen(incoming: String?, sequence: Int, onLinkConsumed: () -> Unit) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val coordinator = remember { XiaodingCoordinator.get(context) }
    var raw by rememberSaveable { mutableStateOf("") }
    var identified by rememberSaveable { mutableStateOf("") }
    var message by rememberSaveable { mutableStateOf("扫描设备二维码，或粘贴二维码原文。") }
    var consumed by rememberSaveable { mutableIntStateOf(0) }
    val device = LifePolicy.parseCode(identified)
    fun identify(code: String) {
        val parsed = LifePolicy.parseCode(code)
        if (parsed == null) { message = "无法识别此设备码。支持海乐生活官方机器码和校钉 KLCXKJ-Water 设备码。"; return }
        val pending = coordinator.state.value.journal
        if (pending != null && pending.step != WaterStep.COMPLETE && parsed.provider == LifeProvider.XIAODING && pending.code != parsed.raw) {
            message = "请先结束并结算当前用水，再切换其他用水设备。"; return
        }
        identified = parsed.raw; raw = parsed.raw
        if (parsed.provider == LifeProvider.XIAODING) coordinator.selectDevice(parsed)
        message = "已识别设备；账号与设备状态将分别核对。"
    }
    val scanner = rememberLauncherForActivityResult(ScanContract()) { result ->
        result.contents?.let(::identify) ?: run { message = "扫码已取消，可重试或粘贴设备码。" }
    }
    fun scan() { scanner.launch(ScanOptions().setDesiredBarcodeFormats(ScanOptions.QR_CODE).setPrompt("扫描海乐生活或校钉设备二维码").setBeepEnabled(false).setOrientationLocked(false).setTimeout(60_000)) }
    val cameraPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) scan() else message = "相机权限未授予，可粘贴二维码原文或在系统设置中授权。"
    }
    fun openHaile() { coordinator.leaveForeground(); context.startActivity(Intent(context, HaileActivity::class.java)) }
    LaunchedEffect(sequence) {
        if (incoming != null && sequence > consumed) {
            consumed = sequence
            val link = LifePolicy.parseLink(incoming)
            onLinkConsumed()
            if (link == null) { message = "生活服务链接无效。"; return@LaunchedEffect }
            if (link.device != null) identify(link.device.raw)
            else if (link.provider == LifeProvider.HAILE) openHaile()
        }
    }
    DisposableEffect(coordinator, lifecycle) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_PAUSE) coordinator.leaveForeground() }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer); coordinator.leaveForeground() }
    }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Text("生活服务", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.SemiBold)
        XiaodingAccount(coordinator)
        XiaodingPending(coordinator, ::identify)
        Button(onClick = {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) scan()
            else cameraPermission.launch(Manifest.permission.CAMERA)
        }, modifier = Modifier.fillMaxWidth()) { Text("相机扫描设备码") }
        OutlinedTextField(raw, { if (it.length <= 2048) raw = it }, label = { Text("粘贴二维码原文") }, modifier = Modifier.fillMaxWidth(), minLines = 2, maxLines = 4)
        OutlinedButton(onClick = { identify(raw) }, modifier = Modifier.fillMaxWidth()) { Text("识别设备码") }
        Text(message, style = MaterialTheme.typography.bodySmall)
        if (device?.provider == LifeProvider.XIAODING) XiaodingDevice(coordinator, device)
        Text("海乐生活", style = MaterialTheme.typography.titleMedium)
        if (device?.provider == LifeProvider.HAILE) Text("已识别海乐洗衣机：${device.id}")
        Text("海乐账号仍由独立官方网页处理，网页会话与校钉账号独立。通用 H5 可能不显示登录入口。", style = MaterialTheme.typography.bodySmall)
        OutlinedButton(onClick = ::openHaile, modifier = Modifier.fillMaxWidth()) { Text("海乐官方网页") }
        TextButton(onClick = { context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null))) }) { Text("系统应用权限设置") }
    }
}
