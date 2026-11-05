package cn.cwnu.campus.loginverify

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import java.math.BigDecimal
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONObject

internal data class XiaodingUiState(
    val busy: Boolean = false, val identity: XiaodingIdentity? = null, val projects: List<JSONObject> = emptyList(),
    val challenge: JSONObject? = null, val captchaForSms: Boolean = false, val device: JSONObject? = null,
    val deviceStatus: XiaodingProtocol.DeviceStatus? = null, val journal: WaterJournal? = null,
    val message: String = "请使用本人的校钉账号登录。本机账号与网页独立。",
    val recoveryBlocked: Boolean = false,
    val needsLogin: Boolean = false,
)

/** Process-local controller. The journal, never an automatic command replay, survives process death. */
internal class XiaodingCoordinator private constructor(private val context: Context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val credentials = XiaodingSessionStore(context)
    private val api = XiaodingApi { identity -> credentials.save(identity) }
    private val journalStore = XiaodingSessionStore(context, "xiaoding-water-journal")
    private val mutableState = MutableStateFlow(XiaodingUiState())
    val state = mutableState.asStateFlow()
    val ble = LifeBleController(context)
    private var operation: Job? = null
    private var stopRequested = false
    private var selectedCode: LifeDevice? = null

    init {
        scope.launch {
            try {
                val journal = journalStore.loadText()?.let(WaterJournal::parse)
                val identity = try { credentials.load() } catch (_: Exception) { null }
                mutableState.value = XiaodingUiState(identity = identity, journal = journal,
                    message = if (journal != null && journal.step != WaterStep.COMPLETE) "存在未完成用水记录。请重新连接同一设备并核对结果；不会自动启动或重复结算。"
                    else if (identity != null) "已恢复本机校钉会话，可刷新余额与设备。" else XiaodingUiState().message)
            } catch (_: Exception) { mutableState.value = XiaodingUiState(recoveryBlocked = true, message = "本机用水记录无法解密，已禁止新启动。请先用官方应用核对未结束消费并保留本机记录。") }
        }
    }
    private fun update(change: (XiaodingUiState) -> XiaodingUiState) { mutableState.value = change(mutableState.value) }
    private fun run(message: String, action: suspend () -> Unit) {
        if (mutableState.value.busy) return
        update { it.copy(busy = true, message = message) }
        operation = scope.launch {
            try { action() }
            catch (failure: Exception) {
                if ((failure as? XiaodingApiException)?.expired == true) {
                    credentials.clear()
                    update { it.copy(needsLogin = true) }
                }
                update { it.copy(message = failure.message?.take(240) ?: "操作未完成，请重新检查当前设备与平台状态。") }
            }
            finally { update { it.copy(busy = false) }; updateNotification() }
        }
    }
    fun beginCaptcha(forSms: Boolean) = run("正在获取校钉人工滑块…") {
        val challenge = api.captcha()
        update { it.copy(challenge = challenge, captchaForSms = forSms, message = "请手动拖动拼图完成平台验证。") }
    }
    fun cancelCaptcha() { if (!mutableState.value.busy) update { it.copy(challenge = null, message = "验证已取消。") } }
    fun requestSms(phone: String) = run("正在向本人手机号发送校钉验证码…") {
        api.sendSms(phone)
        update { it.copy(message = "平台已接受短信请求，请输入本人收到的验证码。60 秒后可重新获取。") }
    }
    fun submitCaptcha(x: Double, phone: String, secret: String, sms: Boolean) = run("正在核对人工滑块…") {
        val snapshot = mutableState.value
        val challenge = checkNotNull(snapshot.challenge) { "请重新获取人工滑块" }
        check(api.checkCaptcha(challenge, x)) { "滑块验证未通过，请刷新后重试" }
        if (snapshot.captchaForSms) {
            api.sendSms(phone)
            update { it.copy(challenge = null, message = "平台已接受短信请求，请输入本人收到的验证码。") }
        } else {
            val identity = api.login(phone, secret, sms)
            mutableState.value.journal?.takeIf { it.step != WaterStep.COMPLETE }?.let { check(identity.user.optString("guid") == it.ownerGuid) { "请登录未完成用水所属的原账号" } }
            credentials.save(identity)
            update { it.copy(identity = identity, needsLogin = false, challenge = null, device = null, deviceStatus = null, message = "本人校钉账号已连接，可以刷新余额并检查设备。") }
        }
    }
    fun refreshAccount() = run("正在查询本人校钉钱包…") {
        val identity = checkNotNull(mutableState.value.identity) { "请先登录校钉" }
        identity.wallet = api.wallet(identity)
        credentials.save(identity)
        update { it.copy(identity = identity, message = "已读取平台钱包最新余额。") }
    }
    fun loadProjects() = run("正在读取可选项目…") {
        val identity = checkNotNull(mutableState.value.identity) { "请先登录校钉" }
        val projects = api.projects(identity)
        update { it.copy(projects = projects, message = "请选择本人的学校项目。") }
    }
    fun chooseProject(project: JSONObject) = run("正在切换校钉项目…") {
        mutableState.value.journal?.takeIf { it.step != WaterStep.COMPLETE }?.let { pending ->
            checkOwner(pending)
            check(project.optLong("codeNo") == pending.projectNo) { "未完成用水只能恢复原项目，不能切换到其他项目" }
        }
        val identity = api.selectProject(checkNotNull(mutableState.value.identity), project)
        credentials.save(identity)
        ble.disconnect()
        update { it.copy(identity = identity, projects = emptyList(), device = null, deviceStatus = null, message = "项目已选择，请检查所选设备。") }
    }
    fun logout() = run("正在退出本机校钉账号…") {
        check(XiaodingWaterSafety.mayAuthorize(mutableState.value.journal)) { "当前有未完成用水，暂不能退出；请先停水并结算或使用官方应用核对" }
        credentials.clear(); ble.disconnect()
        update { XiaodingUiState(journal = it.journal, message = "已清除本机校钉会话。") }
    }
    fun selectDevice(code: LifeDevice) {
        if (code.provider != LifeProvider.XIAODING) return
        val pending = mutableState.value.journal
        if (pending != null && pending.step != WaterStep.COMPLETE && pending.code != code.raw) {
            update { it.copy(message = "请先结束并结算当前设备，不能切换用水设备。") }; return
        }
        if (selectedCode?.raw != code.raw) {
            ble.disconnect(); selectedCode = code
            update { it.copy(device = null, deviceStatus = null) }
        }
    }
    private fun identity(): XiaodingIdentity = checkNotNull(mutableState.value.identity) { "请先登录本人校钉账号" }
    private fun checkOwner(journal: WaterJournal) {
        val identity = identity()
        check(identity.user.optString("guid") == journal.ownerGuid && identity.user.optLong("uid") == journal.ownerUid && identity.wallet.optString("guid") == journal.walletGuid) { "未完成用水属于另一账号，必须使用原账号处理" }
    }
    private fun save(journal: WaterJournal) { journalStore.saveText(journal.json()); update { it.copy(journal = journal) }; updateNotification() }
    private fun current(): WaterJournal = checkNotNull(mutableState.value.journal) { "没有可操作的本次用水记录" }.also(::checkOwner)
    private suspend fun queryDevice(code: LifeDevice): XiaodingProtocol.DeviceStatus {
        ble.prepare(code)
        return XiaodingProtocol.status(ble.exchange(XiaodingProtocol.encode(XiaodingProtocol.QUERY)))
    }
    fun inspectDevice(code: LifeDevice) = run("正在核对校钉设备和平台项目…") {
        selectDevice(code)
        check(selectedCode?.raw == code.raw) { "请先处理原设备的用水" }
        val identity = identity()
        val device = api.device(identity, code)
        credentials.save(identity)
        val status = queryDevice(code)
        val projectNo = checkNotNull(identity.project).getLong("codeNo")
        XiaodingWaterSafety.verifyStatus(status, projectNo)
        mutableState.value.journal?.takeIf { it.step != WaterStep.COMPLETE }?.let { pending ->
            check(device.optString("guid") == pending.deviceGuid) { "平台设备编号与未完成用水记录不一致" }
            XiaodingWaterSafety.verifyStatus(status, pending.projectNo, pending.deviceNo)
        }
        check(device.optString("deviceCode").replace(":", "").equals(code.id, true) && device.optString("producerCode") == "107001" && device.optInt("status") == 1) { "平台设备资料与扫描地址不一致或设备已停用" }
        check(device.optInt("offlineStatus") != 11) { "此设备当前走 4G 控制分支，尚未接入本分支" }
        update { it.copy(device = device, deviceStatus = status, message = "已读取真实平台费率与设备状态：${chargeLabel(status.charge)}。") }
    }
    fun start(deposit: BigDecimal, allowOutsideHours: Boolean = false) = run("正在核对设备并申请本次用水…") {
        check(!mutableState.value.recoveryBlocked && XiaodingWaterSafety.mayAuthorize(mutableState.value.journal)) { "已有未完成或损坏的会话记录，不会重复授信" }
        check(!mutableState.value.needsLogin) { "校钉会话失效，请先重新登录本人账号" }
        val identity = identity()
        val code = checkNotNull(selectedCode)
        val device = checkNotNull(mutableState.value.device) { "请先检查设备" }
        val hours = XiaodingWaterSafety.businessHours(device)
        check(hours >= 0) { "当前不在平台规定的营业时间内，设备禁止使用" }
        check(hours != 0 || allowOutsideHours) { "当前在平台建议时段之外，请重新核对设备提示并确认" }
        val status = queryDevice(code)
        val project = checkNotNull(identity.project)
        XiaodingWaterSafety.verifyStatus(status, project.getLong("codeNo"))
        check(status.charge == 0 && status.supportsStart) { "设备正在使用、待处理或版本暂不支持，不能启动" }
        val milli = deposit.movePointRight(3).longValueExact()
        check(milli > 0 && deposit <= api.availableMoney(identity)) { "预付金额须大于零且不超过本人钱包余额" }
        val drinking = device.getBoolean("_drinking")
        check(api.userWaterState(identity, drinking) == null) { "平台存在未完成用水，请先恢复处理" }
        val orderNo = SimpleDateFormat("yyyyMMddHHmmss", Locale.ROOT).apply { timeZone = TimeZone.getTimeZone("Asia/Shanghai") }.format(Date())
        val tariff = XiaodingProtocol.Tariff(device.getInt("rateCode"), device.getLong("rateOne"), device.getLong("rateTwo"), device.getLong("rateThree"),
            device.getString("measureModeCode").toInt(), device.optString("minChargeUnitCode").takeIf(String::isNotBlank)?.toInt() ?: 10, device.getInt("waterStoppingTime"))
        val command = XiaodingProtocol.start(status, tariff, orderNo, identity.user.getLong("uid"), milli)
        api.prepareOpenWater(identity, device, orderNo, deposit, status)
        val journal = WaterJournal(code.raw, identity.user.getString("guid"), identity.user.getLong("uid"), identity.wallet.getString("guid"), status.projectNo,
            device.getString("guid"), status.deviceNo, orderNo, deposit.toPlainString(), drinking, WaterStep.AUTHORIZING, statusHex = XiaodingProtocol.hex(status.raw))
        save(journal); stopRequested = false
        try { ensureForeground() } catch (_: RuntimeException) {
            journalStore.clear(); update { it.copy(journal = null) }
            error("无法启用持续用水通知，未申请平台授信或启动设备。")
        }
        val grant = api.openWater(identity, device, orderNo, deposit, status)
        verifyPlatformRecord(grant, journal, requireGuid = true)
        val authorized = journal.copy(step = WaterStep.AUTHORIZED, consumeGuid = grant.getString("guid"))
        save(authorized)
        if (stopRequested) { update { it.copy(message = "平台已授权，已取消后续启动。请核对平台未完成记录；设备尚未确认出水。") }; return@run }
        save(authorized.copy(step = WaterStep.STARTING))
        XiaodingProtocol.requireAck(ble.exchange(command), XiaodingProtocol.START)
        save(authorized.copy(step = WaterStep.ACTIVE))
        update { it.copy(message = "设备已确认本次用水启动。使用结束后请点击“停止用水”，并核对结算。") }
        if (stopRequested) performStop()
    }
    fun stop() {
        stopRequested = true
        if (mutableState.value.busy) { update { it.copy(message = "结束请求已记录，当前操作返回后不再继续启动；若已启动将发送停止。") }; return }
        run("正在停止本次用水…") { performStop() }
    }
    private suspend fun performStop() {
        var journal = current()
        check(XiaodingWaterSafety.mayStopAndCollect(journal)) { "已进入平台结算阶段，请只读核对平台结果或完成设备收尾，不会再次采集并重复结算" }
        ensureForeground()
        val code = checkNotNull(LifePolicy.parseCode(journal.code))
        val status = queryDevice(code)
        XiaodingWaterSafety.verifyStatus(status, journal.projectNo, journal.deviceNo)
        update { it.copy(deviceStatus = status) }
        check(status.charge in setOf(0, 1, 3)) { "设备当前状态不支持结束本人用水：${chargeLabel(status.charge)}" }
        if (status.charge == 1) {
            check(status.userUid == journal.ownerUid) { "当前用水不属于本人，不能停止其他账号的设备" }
            journal = journal.copy(step = WaterStep.STOPPING); save(journal)
            XiaodingProtocol.requireAck(ble.exchange(XiaodingProtocol.encode(XiaodingProtocol.STOP)), XiaodingProtocol.STOP)
            journal = journal.copy(step = WaterStep.STOPPED); save(journal)
        } else if (status.charge == 0) {
            error("设备当前空闲，无法取得有效消费记录。平台用水结果仍需核对，未执行异常关闭。")
        }
        save(journal.copy(step = WaterStep.COLLECTING))
        val record = XiaodingProtocol.consumption(ble.exchange(XiaodingProtocol.encode(XiaodingProtocol.COLLECT)))
        XiaodingWaterSafety.verifyRecord(journal, record)
        save(journal.copy(step = WaterStep.AWAIT_SETTLEMENT, recordHex = XiaodingProtocol.hex(record.raw), statusHex = XiaodingProtocol.hex(status.raw)))
        update { it.copy(message = "设备已停止并返回本人消费 ${BigDecimal.valueOf(record.milliYuan, 3).toPlainString()} 元。请确认结算。") }
    }
    fun settle() = run("正在向校钉结算本次消费…") {
        val journal = current()
        check(XiaodingWaterSafety.maySettle(journal)) { "当前记录不允许再次结算，请先核对平台结果" }
        val status = XiaodingProtocol.status(XiaodingProtocol.Frame(XiaodingProtocol.QUERY, XiaodingProtocol.unhex(journal.statusHex)))
        val record = XiaodingProtocol.consumption(XiaodingProtocol.Frame(XiaodingProtocol.COLLECT, XiaodingProtocol.unhex(journal.recordHex)))
        XiaodingWaterSafety.verifyRecord(journal, record)
        save(journal.copy(step = WaterStep.SETTLING))
        val result = api.settleWater(identity(), journal.consumeGuid, journal.drinking, status, record)
        confirmSettlement(result, journal)
        update { it.copy(message = "平台已确认结算。请点击“完成设备记录清理”收尾。") }
    }
    private fun verifyPlatformRecord(record: JSONObject, journal: WaterJournal, requireGuid: Boolean) {
        if (requireGuid) check(record.optString("guid").isNotBlank()) { "平台未返回用水记录编号" }
        check(record.optLong("userUid") == journal.ownerUid && record.optString("userGuid") == journal.walletGuid && record.optString("projectWaterMeterGuid") == journal.deviceGuid) { "平台用水记录归属或设备不一致，已停止后续操作" }
        check(record.optString("deviceOrderNo") == journal.deviceOrderNo) { "平台用水时间编号不一致，已停止后续操作" }
    }
    private fun confirmSettlement(record: JSONObject, journal: WaterJournal) {
        verifyPlatformRecord(record, journal, true)
        check(record.optString("guid") == journal.consumeGuid) { "平台返回了其他用水记录" }
        val money = record.opt("money")?.toString()?.toBigDecimalOrNull()
        check(money != null && money.signum() > 0 && record.optString("orderGuid").isNotBlank()) { "平台未确认有效结算订单，设备记录已保留" }
        save(journal.copy(step = WaterStep.SETTLED_AWAIT_CLEAR, orderGuid = record.getString("orderGuid"), settledAmount = money.toPlainString()))
    }
    fun refreshPending() = run("正在只读核对平台用水结果…") {
        val journal = current()
        if (journal.consumeGuid.isNotBlank()) {
            val detail = api.waterDetail(identity(), journal.consumeGuid, journal.drinking)
            verifyPlatformRecord(detail, journal, true)
            if (journal.recordHex.isNotBlank() && detail.optString("orderGuid").isNotBlank()) confirmSettlement(detail, journal)
            else update { it.copy(message = "平台记录已读取，尚未确认有效结算。请先重新连接并停止/采集；不会重复创建授信或提交结算。") }
        } else {
            val detail = api.userWaterState(identity(), journal.drinking)
            checkNotNull(detail) { "平台尚未查到本次授信。请求结果仍未确认，保留本机记录；请稍后核对或用官方应用处理。" }
            verifyPlatformRecord(detail, journal, true)
            save(journal.copy(consumeGuid = detail.getString("guid"), step = WaterStep.UNCERTAIN))
            update { it.copy(message = "已找回同一笔平台记录。请检查设备并结束/采集，不会重新授信或自动启动。") }
        }
    }
    fun clearSettled() = run("正在核对结算并完成设备收尾…") {
        var journal = current()
        check(XiaodingWaterSafety.mayClear(journal)) { "平台尚未确认结算，禁止清除设备记录" }
        val detail = api.waterDetail(identity(), journal.consumeGuid, journal.drinking)
        confirmSettlement(detail, journal); journal = current()
        val status = queryDevice(checkNotNull(LifePolicy.parseCode(journal.code)))
        XiaodingWaterSafety.verifyStatus(status, journal.projectNo, journal.deviceNo)
        if (status.charge == 0) { save(journal.copy(step = WaterStep.COMPLETE)); endForeground(); ble.disconnect(); update { it.copy(message = "结算已确认，设备记录已完成处理。") }; return@run }
        check(status.charge == 3) { "设备当前不是待清理状态，保留本机记录" }
        val record = XiaodingProtocol.consumption(ble.exchange(XiaodingProtocol.encode(XiaodingProtocol.COLLECT)))
        XiaodingWaterSafety.verifyRecord(journal, record)
        check(XiaodingProtocol.hex(record.raw) == journal.recordHex) { "设备记录已变化，禁止清除" }
        save(journal.copy(step = WaterStep.CLEARING))
        XiaodingProtocol.requireAck(ble.exchange(XiaodingProtocol.clear(status, record)), XiaodingProtocol.CLEAR)
        save(journal.copy(step = WaterStep.COMPLETE)); endForeground(); ble.disconnect()
        update { it.copy(message = "设备已确认记录清理，平台结算订单 ${journal.orderGuid}。") }
    }
    fun leaveForeground() { if (mutableState.value.journal?.step in setOf(null, WaterStep.COMPLETE)) ble.disconnect("已离开生活服务，蓝牙连接关闭。") }
    fun availableMoney(): BigDecimal? = try { mutableState.value.identity?.let(api::availableMoney) } catch (_: Exception) { null }
    fun maximumDeposit(device: JSONObject): BigDecimal? = try { mutableState.value.identity?.let { api.maximumDeposit(it, device) } } catch (_: Exception) { null }
    fun serviceDestroyed() {
        if (mutableState.value.journal?.step in setOf(null, WaterStep.COMPLETE)) return
        ble.disconnect("后台连接已停止，设备结果待重新检查。")
        update { it.copy(message = "后台连接已关闭。请重新检查未完成用水；断开蓝牙不代表停水。") }
    }
    private fun ensureForeground() { ContextCompat.startForegroundService(context, Intent(context, XiaodingWaterService::class.java)) }
    private fun endForeground() { context.stopService(Intent(context, XiaodingWaterService::class.java)) }
    private fun updateNotification() { XiaodingWaterService.refresh(context, mutableState.value.journal) }
    companion object {
        @Volatile private var instance: XiaodingCoordinator? = null
        fun get(context: Context): XiaodingCoordinator = instance ?: synchronized(this) { instance ?: XiaodingCoordinator(context.applicationContext).also { instance = it } }
        fun currentInstance(): XiaodingCoordinator? = instance
        fun chargeLabel(charge: Int): String = when (charge) { 0 -> "空闲"; 1 -> "正在用水"; 2 -> "刷卡用水中"; 3 -> "有待采集消费记录"; else -> "未知状态 $charge" }
    }
}
