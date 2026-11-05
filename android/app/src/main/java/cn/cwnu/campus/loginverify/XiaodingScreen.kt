package cn.cwnu.campus.loginverify

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.os.Build
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import java.math.BigDecimal
import org.json.JSONObject

@Composable
internal fun XiaodingAccount(coordinator: XiaodingCoordinator) {
    val state by coordinator.state.collectAsStateWithLifecycle()
    // Password/SMS values deliberately never use rememberSaveable or persistent storage.
    var phone by remember { mutableStateOf("") }
    var secret by remember { mutableStateOf("") }
    var sms by remember { mutableStateOf(false) }
    var projectSearch by remember { mutableStateOf("") }
    var reauthenticate by remember { mutableStateOf(false) }
    Text("校钉账号", style = MaterialTheme.typography.titleMedium)
    val identity = state.identity
    LaunchedEffect(identity?.token) { if (identity != null) reauthenticate = false }
    if (!BuildConfig.XIAODING_CONFIGURED && (identity == null || reauthenticate || state.needsLogin)) {
        Text("此版本尚未配置校钉连接参数。请由应用维护者完成配置后使用账号登录。", style = MaterialTheme.typography.bodyMedium)
        return
    }
    if (identity == null || reauthenticate || state.needsLogin) {
        Row {
            TextButton(onClick = { sms = false; secret = "" }, enabled = !state.busy) { Text(if (!sms) "● 密码登录" else "密码登录") }
            TextButton(onClick = { sms = true; secret = "" }, enabled = !state.busy) { Text(if (sms) "● 短信登录" else "短信登录") }
        }
        OutlinedTextField(phone, { if (it.length <= 11) phone = it }, label = { Text("本人校钉手机号") }, modifier = Modifier.fillMaxWidth(), singleLine = true, enabled = !state.busy)
        OutlinedTextField(secret, { if (it.length <= 128) secret = it }, label = { Text(if (sms) "短信验证码" else "校钉密码") }, visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth(), singleLine = true, enabled = !state.busy)
        if (sms) OutlinedButton(onClick = { coordinator.requestSms(phone) }, enabled = !state.busy && phone.matches(Regex("1[3-9]\\d{9}"))) { Text("获取短信验证码") }
        Button(onClick = { coordinator.beginCaptcha(false) }, enabled = !state.busy && phone.matches(Regex("1[3-9]\\d{9}")) && secret.isNotBlank()) { Text("验证并登录本人账号") }
        Text("登录会话单独加密保存在本机；密码与验证码不保存。", style = MaterialTheme.typography.bodySmall)
    } else {
        val number = identity.user.optString("phone")
        Text("已连接：${if (number.length == 11) number.take(3) + "****" + number.takeLast(4) else identity.user.optString("alias", "本人账号")}")
        Text("钱包余额：¥${identity.wallet.optString("money", "—")}", style = MaterialTheme.typography.titleMedium)
        identity.project?.let { p ->
            Text("${p.optString("enterpriseName")} · ${p.optString("name")}")
            Text("本项目可用：¥${coordinator.availableMoney()?.toPlainString() ?: "待查询"}", style = MaterialTheme.typography.bodySmall)
        } ?: Text("请先选择本人的学校项目，再检查设备。")
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedButton(onClick = coordinator::refreshAccount, enabled = !state.busy) { Text("刷新余额") }
            OutlinedButton(onClick = coordinator::loadProjects, enabled = !state.busy && (XiaodingWaterSafety.mayAuthorize(state.journal) || identity.project == null)) { Text(if (XiaodingWaterSafety.mayAuthorize(state.journal)) "选择项目" else "恢复本次项目") }
        }
        if (state.projects.isNotEmpty()) {
            OutlinedTextField(projectSearch, { projectSearch = it }, label = { Text("输入学校或项目名称") }, modifier = Modifier.fillMaxWidth())
            val found = state.projects.filter { projectSearch.isNotBlank() && (it.optString("name") + it.optString("enterpriseName")).contains(projectSearch, true) }.take(20)
            found.forEach { project -> TextButton(onClick = { coordinator.chooseProject(project) }, enabled = !state.busy) { Text("${project.optString("enterpriseName")} · ${project.optString("name")}") } }
            if (projectSearch.isNotBlank() && found.isEmpty()) Text("没有匹配的项目，请核对官方项目名称。")
        }
        TextButton(onClick = coordinator::logout, enabled = !state.busy && XiaodingWaterSafety.mayAuthorize(state.journal)) { Text("退出本机校钉账号") }
        TextButton(onClick = { reauthenticate = true }, enabled = !state.busy) { Text("重新登录本人账号") }
    }
    if (state.busy) CircularProgressIndicator()
    Text(state.message, style = MaterialTheme.typography.bodySmall)
    state.challenge?.let { challenge -> CaptchaDialog(challenge, state.busy, state.message, coordinator::cancelCaptcha, { coordinator.beginCaptcha(state.captchaForSms) }) { x ->
        coordinator.submitCaptcha(x, phone, secret, sms)
        if (!state.captchaForSms) secret = ""
    } }
}

private fun decodePuzzle(text: String): android.graphics.Bitmap {
    require(text.length in 8..2_000_000)
    val bytes = Base64.decode(text.substringAfter("base64,", text), Base64.DEFAULT)
    val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
    require(options.outWidth in 1..2048 && options.outHeight in 1..2048)
    return checkNotNull(BitmapFactory.decodeByteArray(bytes, 0, bytes.size))
}

@Composable
private fun CaptchaDialog(challenge: JSONObject, busy: Boolean, message: String, cancel: () -> Unit, refresh: () -> Unit, submit: (Double) -> Unit) {
    val bitmaps = remember(challenge) { try { decodePuzzle(challenge.getString("originalImageBase64")) to decodePuzzle(challenge.getString("jigsawImageBase64")) } catch (_: Exception) { null } }
    var x by remember(challenge) { mutableStateOf(0f) }
    AlertDialog(onDismissRequest = { if (!busy) cancel() }, title = { Text("校钉人工滑块验证") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(message, style = MaterialTheme.typography.bodySmall)
                if (bitmaps == null) Text("官方验证码图像无法显示，请取消并重新获取。")
                else {
                    val (base, piece) = bitmaps
                    Text("手动拖动滑块，让拼图对齐缺口，再点击验证。")
                    BoxWithConstraints(Modifier.fillMaxWidth()) {
                        val ratio = maxWidth.value / base.width
                        Image(base.asImageBitmap(), "官方验证底图", Modifier.width(maxWidth).height((base.height * ratio).dp))
                        Image(piece.asImageBitmap(), "可移动拼图", Modifier.offset(x = (x * ratio).dp).width((piece.width * ratio).dp).height((piece.height * ratio).dp))
                    }
                    Slider(x, { x = it }, valueRange = 0f..(base.width - piece.width).coerceAtLeast(1).toFloat(), enabled = !busy)
                }
                TextButton(onClick = refresh, enabled = !busy) { Text("刷新验证图片") }
            }
        }, confirmButton = { TextButton(onClick = { submit(x.toDouble()) }, enabled = !busy && bitmaps != null) { Text("验证") } },
        dismissButton = { TextButton(onClick = cancel, enabled = !busy) { Text("取消") } })
}

@Composable
internal fun XiaodingDevice(coordinator: XiaodingCoordinator, code: LifeDevice) {
    val context = LocalContext.current
    val state by coordinator.state.collectAsStateWithLifecycle()
    val bleState by coordinator.ble.state.collectAsStateWithLifecycle()
    var deposit by remember(code.raw) { mutableStateOf("") }
    var confirm by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf("") }
    var requestedDeposit by remember { mutableStateOf<BigDecimal?>(null) }
    var requestedOutsideHours by remember { mutableStateOf(false) }
    val permissions = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { coordinator.ble.permissionResult() }
    val notifications = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val money = requestedDeposit; requestedDeposit = null
        if (granted && money != null) coordinator.start(money, requestedOutsideHours) else notice = "通知权限未允许，尚未申请授信或启动。用水通知提供随时停止入口。"
    }
    Text("校钉用水设备", style = MaterialTheme.typography.titleMedium)
    Text("蓝牙地址：${code.mac}")
    Text("机器屏幕可能仅显示后 10 位：${code.id.takeLast(10)}", style = MaterialTheme.typography.bodySmall)
    OutlinedButton(onClick = {
        if (coordinator.ble.missingPermissions().isNotEmpty()) permissions.launch(coordinator.ble.missingPermissions())
        else coordinator.inspectDevice(code)
    }, enabled = !state.busy && state.identity != null) { Text(if (coordinator.ble.missingPermissions().isEmpty()) "连接并检查此设备" else "允许蓝牙权限") }
    Text(bleState.message, style = MaterialTheme.typography.bodySmall)
    val device = state.device
    val hours = device?.let { try { XiaodingWaterSafety.businessHours(it) } catch (_: Exception) { -1 } } ?: -1
    val maximum = device?.let(coordinator::maximumDeposit)
    if (device != null && device.optString("deviceCode").replace(":", "").equals(code.id, true)) {
        Text(listOf(device.optString("projectName"), device.optString("projectHouseName"), device.optString("name")).filter(String::isNotBlank).joinToString(" · "))
        Text("计费方式：${device.optString("measureMode", "由平台确定")} · ${device.optString("rate")}")
        val minimumRate = device.optString("rateOne").toBigDecimalOrNull()?.movePointLeft(3)?.toPlainString()
        if (minimumRate != null) Text("本次预付金额须高于平台最低费率 ¥$minimumRate。实际消费以设备记录和平台账单为准。", style = MaterialTheme.typography.bodySmall)
        Text("本次最高预付：${maximum?.let { "¥${it.toPlainString()}" } ?: "平台费用配置不完整"}", style = MaterialTheme.typography.bodySmall)
        if (hours == -1) Text("当前不在平台允许的营业时间内，暂不能启动。")
        else if (hours == 0) Text("当前在平台建议时段之外；平台允许继续，启动前请再次确认。")
        state.deviceStatus?.let { Text("设备状态：${XiaodingCoordinator.chargeLabel(it.charge)}") }
        if (XiaodingWaterSafety.mayAuthorize(state.journal) && !state.recoveryBlocked) {
            OutlinedTextField(deposit, { if (it.length <= 10 && it.matches(Regex("[0-9]*\\.?[0-9]{0,2}"))) deposit = it }, label = { Text("本次预付金额（元）") }, modifier = Modifier.fillMaxWidth(), singleLine = true)
            Button(onClick = { confirm = true }, enabled = !state.busy && hours >= 0 && state.deviceStatus?.charge == 0 && maximum != null && deposit.toBigDecimalOrNull()?.let { it.signum() == 1 && it <= maximum } == true) { Text("核对并开始用水") }
        }
    }
    if (notice.isNotBlank()) Text(notice, style = MaterialTheme.typography.bodySmall)
    if (confirm) AlertDialog(onDismissRequest = { confirm = false }, title = { Text("确认本次用水") },
        text = { Text("设备 ${code.mac}\n${device?.optString("projectHouseName").orEmpty()}\n本次预付 ¥$deposit，本项目可用 ¥${coordinator.availableMoney()?.toPlainString() ?: "未知"}。\n平台费率：${device?.optString("measureMode").orEmpty()} ${device?.optString("rate").orEmpty()}。${if (hours == 0) "当前在建议使用时段之外，确认后继续。" else ""}实际消费以设备记录和平台结算为准。启动后可从本页或持续通知停止用水。") },
        confirmButton = { TextButton(onClick = {
            confirm = false; val money = deposit.toBigDecimalOrNull() ?: return@TextButton
            if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) { requestedDeposit = money; requestedOutsideHours = hours == 0; notifications.launch(Manifest.permission.POST_NOTIFICATIONS) }
            else coordinator.start(money, hours == 0)
        }) { Text("确认预付并启动") } }, dismissButton = { TextButton(onClick = { confirm = false }) { Text("取消") } })
}

@Composable
internal fun XiaodingPending(coordinator: XiaodingCoordinator, restoreDevice: (String) -> Unit) {
    val state by coordinator.state.collectAsStateWithLifecycle()
    val journal = state.journal ?: return
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(XiaodingWaterService.stepLabel(journal.step), fontWeight = FontWeight.SemiBold)
            Text("设备 ${LifePolicy.parseCode(journal.code)?.mac.orEmpty()}")
            Text("本次编号 ${journal.deviceOrderNo} · 预付 ¥${journal.deposit}", style = MaterialTheme.typography.bodySmall)
            if (journal.recordHex.isNotBlank()) {
                val record = try { XiaodingProtocol.consumption(XiaodingProtocol.Frame(XiaodingProtocol.COLLECT, XiaodingProtocol.unhex(journal.recordHex))) } catch (_: Exception) { null }
                record?.let { Text("设备消费记录：¥${BigDecimal.valueOf(it.milliYuan, 3).toPlainString()}") }
            }
            if (journal.orderGuid.isNotBlank()) Text("平台结算：¥${journal.settledAmount}\n订单 ${journal.orderGuid}")
            if (journal.step != WaterStep.COMPLETE) {
                TextButton(onClick = { restoreDevice(journal.code) }, enabled = !state.busy) { Text("查看本次设备") }
                if (XiaodingWaterSafety.mayStopAndCollect(journal)) Button(onClick = coordinator::stop, enabled = state.identity != null) { Text("停止本人用水 / 采集记录") }
                if (XiaodingWaterSafety.maySettle(journal)) Button(onClick = coordinator::settle, enabled = !state.busy && state.identity != null) { Text("确认设备金额并结算") }
                if (XiaodingWaterSafety.mayClear(journal)) Button(onClick = coordinator::clearSettled, enabled = !state.busy && state.identity != null) { Text("完成设备记录清理") }
                OutlinedButton(onClick = coordinator::refreshPending, enabled = !state.busy && state.identity != null) { Text("只读核对平台结果") }
                Text("连接中断或请求超时会保留这笔记录。重开后须检查同一设备，当前不会自动启动、重复授信或重复提交结算。", style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}
