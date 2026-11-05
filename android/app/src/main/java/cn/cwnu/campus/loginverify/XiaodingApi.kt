package cn.cwnu.campus.loginverify

import android.os.Build
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.FormBody
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.math.BigDecimal
import java.math.RoundingMode
import java.net.Proxy
import java.net.URLEncoder
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec

internal class XiaodingApiException(message: String, val expired: Boolean = false) : IOException(message)
internal data class XiaodingIdentity(var token: String, val user: JSONObject, var wallet: JSONObject, var project: JSONObject? = null) {
    fun toJson(): JSONObject = JSONObject().put("token", token).put("user", user).put("wallet", wallet).put("project", project ?: JSONObject.NULL)
    companion object {
        fun fromJson(json: JSONObject): XiaodingIdentity {
            val value = XiaodingIdentity(json.getString("token"), json.getJSONObject("user"), json.getJSONObject("wallet"), json.optJSONObject("project"))
            require(value.token.matches(Regex("[A-Za-z0-9._~+/=-]{16,16384}")) && value.user.optString("guid").isNotBlank())
            return value
        }
    }
}

/** Current public client protocol, independently implemented; no payment retries or arbitrary proxy. */
internal class XiaodingApi(private val http: OkHttpClient = OkHttpClient.Builder().proxy(Proxy.NO_PROXY).followRedirects(false).followSslRedirects(false)
        .retryOnConnectionFailure(false).connectTimeout(15, TimeUnit.SECONDS).readTimeout(20, TimeUnit.SECONDS)
        .callTimeout(25, TimeUnit.SECONDS).build(), private val onIdentityChanged: (XiaodingIdentity) -> Unit = {}) {
    private var challengeToken: String? = null
    private var challengeUntil = 0L
    private var verifiedUntil = 0L
    private var smsUntil = 0L
    private val clientId = "OAUTH2_CLIENT_HUIYOU_APP"
    private fun crypt(value: String, decrypt: Boolean = false, pointKey: String? = null): String {
        check(pointKey != null || BuildConfig.XIAODING_AES_KEY.isNotBlank() && BuildConfig.XIAODING_AES_IV.isNotBlank()) { "此构建未配置校钉连接参数，请联系应用维护者。" }
        val cipher = Cipher.getInstance(if (pointKey == null) "AES/CBC/PKCS5Padding" else "AES/ECB/PKCS5Padding")
        val key = SecretKeySpec((pointKey ?: BuildConfig.XIAODING_AES_KEY).toByteArray(Charsets.UTF_8), "AES")
        val mode = if (decrypt) Cipher.DECRYPT_MODE else Cipher.ENCRYPT_MODE
        if (pointKey == null) cipher.init(mode, key, IvParameterSpec(BuildConfig.XIAODING_AES_IV.toByteArray(Charsets.UTF_8))) else cipher.init(mode, key)
        val input = if (decrypt) Base64.decode(value, Base64.NO_WRAP) else value.toByteArray(Charsets.UTF_8)
        val output = try { cipher.doFinal(input) } finally { input.fill(0) }
        return try { if (decrypt) output.toString(Charsets.UTF_8) else Base64.encodeToString(output, Base64.NO_WRAP) } finally { output.fill(0) }
    }
    private fun encrypted(value: JSONObject) = JSONObject().put("encryptParam", crypt(value.toString()))
    private fun segment(value: String): String { require(value.matches(Regex("[A-Za-z0-9_-]{1,100}"))) { "校钉返回的标识无效" }; return value }
    private fun cleanMessage(value: String): String = value.replace(Regex("[\\r\\n<>]"), " ")
        .replace(Regex("1[3-9]\\d{9}")) { it.value.take(3) + "****" + it.value.takeLast(4) }.take(140)
    private fun fields(source: JSONObject, names: String): JSONObject = JSONObject().also { out ->
        names.split(',').forEach { if (source.has(it) && !source.isNull(it)) out.put(it, source.get(it)) }
    }
    private suspend fun request(path: String, method: String = "GET", data: JSONObject? = null,
        identity: XiaodingIdentity? = null, form: Boolean = false): Any? = withContext(Dispatchers.IO) {
        require(path.startsWith("/") && !path.contains("..") && !path.contains('?'))
        val url = ("https://xiaodingoo.com/gateway" + path).toHttpUrl().newBuilder()
        if (method == "GET") data?.keys()?.forEach { url.addQueryParameter(it, data.get(it).toString()) }
        val builder = Request.Builder().url(url.build()).header("Accept", "application/json")
        val system = JSONObject().put("tn", Build.MODEL).put("mfn", Build.MANUFACTURER).put("sn", "android")
            .put("sy", Build.VERSION.RELEASE).put("av", "CWNU-0.7")
        builder.header("User_System_Info", URLEncoder.encode(system.toString(), "UTF-8"))
        identity?.let { id ->
            builder.header("Authorization", "Bearer ${id.token}").header("Tenant-Guid", clientId)
                .header("Tenant-User-Guid", segment(id.user.getString("guid")))
            id.project?.let { p -> builder.header("Tenant-Enterprise-Guid", segment(p.getString("enterpriseGuid")))
                .header("Tenant-Enterprise-No", p.getLong("codeNo").toString()) }
            id.wallet.optString("guid").takeIf { it.isNotBlank() }?.let { builder.header("Tenant-User-Wallet-Guid", segment(it)) }
        }
        if (method != "GET") {
            val body = if (form) FormBody.Builder().apply { data?.keys()?.forEach { add(it, data.get(it).toString()) } }.build()
                else (data ?: JSONObject()).toString().toRequestBody("application/json; charset=utf-8".toMediaType())
            builder.method(method, body)
        }
        val response = try { http.newCall(builder.build()).execute() }
        catch (failure: IOException) {
            Log.w("CWNU_Xiaoding", "$method transport failure: ${failure.javaClass.simpleName}; cause=${failure.cause?.javaClass?.simpleName ?: "none"}")
            throw XiaodingApiException(if (method == "GET") "校钉查询连接中断，请检查网络后重试。"
                else "校钉连接中断。用水操作结果需重新查询，不能据此判断已停水或已结算。")
        }
        response.use { result ->
            if (result.code == 401) throw XiaodingApiException("校钉登录已失效，请重新登录", true)
            if (result.code != 200) throw XiaodingApiException("校钉服务返回 ${result.code}，请稍后重试")
            val source = result.body?.source() ?: throw XiaodingApiException("校钉返回为空")
            if (source.request(2_097_153)) throw XiaodingApiException("校钉响应过大")
            val envelope = try { JSONObject(source.readUtf8()) } catch (_: Exception) { throw XiaodingApiException("校钉返回格式无法识别") }
            if (envelope.optInt("code", -1) != 1) throw XiaodingApiException(cleanMessage(envelope.optString("message", "校钉未确认操作成功")))
            result.header("Authorization")?.removePrefix("Bearer ")?.takeIf { it.matches(Regex("[A-Za-z0-9._~+/=-]{16,16384}")) }?.let { token ->
                identity?.let { if (it.token != token) { it.token = token; onIdentityChanged(it) } }
            }
            envelope.opt("data").takeUnless { it == JSONObject.NULL }
        }
    }
    private fun obj(value: Any?): JSONObject = value as? JSONObject ?: throw XiaodingApiException("校钉缺少必要数据")
    suspend fun captcha(): JSONObject {
        verifiedUntil = 0; challengeToken = null
        val value = obj(request("/authorization/oauth2/whole/encrypt/captcha/get", "POST", JSONObject().put("captchaType", "blockPuzzle")))
        require(value.optString("token").isNotBlank() && value.optString("secretKey").toByteArray().size in setOf(16,24,32)) { "校钉验证码格式无效" }
        challengeToken = value.getString("token"); challengeUntil = SystemClock.elapsedRealtime() + 120_000
        return value
    }
    suspend fun checkCaptcha(challenge: JSONObject, x: Double): Boolean {
        require(x.isFinite() && x in 0.0..4096.0 && challenge.optString("token") == challengeToken && SystemClock.elapsedRealtime() < challengeUntil) { "请刷新滑块验证码" }
        challengeToken = null; verifiedUntil = 0
        val point = JSONObject().put("x", x).put("y", 5)
        val checked = obj(request("/authorization/oauth2/whole/encrypt/captcha/check", "POST", JSONObject().put("captchaType", "blockPuzzle")
            .put("token", challenge.getString("token")).put("pointJson", crypt(point.toString(), pointKey = challenge.getString("secretKey")))))
        if (!checked.optBoolean("result", false)) throw XiaodingApiException("滑块验证未通过，请刷新后重试")
        verifiedUntil = SystemClock.elapsedRealtime() + 90_000
        return true
    }
    suspend fun sendSms(phone: String) {
        require(phone.matches(Regex("1[3-9]\\d{9}"))) { "请输入正确手机号" }
        require(SystemClock.elapsedRealtime() >= smsUntil) { "请稍后再获取验证码" }
        smsUntil = SystemClock.elapsedRealtime() + 60_000
        request("/notice/api/sms/encrypt/send", "POST", encrypted(JSONObject().put("phone", phone)))
    }
    suspend fun login(phone: String, passwordOrCode: String, sms: Boolean): XiaodingIdentity {
        require(phone.matches(Regex("1[3-9]\\d{9}")) && passwordOrCode.isNotBlank() && passwordOrCode.length <= 128)
        require(SystemClock.elapsedRealtime() < verifiedUntil) { "请先手动完成滑块验证" }; verifiedUntil = 0
        check(BuildConfig.XIAODING_CLIENT_SECRET.isNotBlank()) { "此构建未配置校钉连接参数，请联系应用维护者。" }
        val payload = JSONObject().put("username", phone).put(if (sms) "captcha" else "password", passwordOrCode)
            .put("clientID", clientId).put("clientSecret", BuildConfig.XIAODING_CLIENT_SECRET)
        val raw = request("/authorization/oauth2/whole/encrypt/login" + if (sms) "/captcha" else "", "POST", encrypted(payload))
        val decoded = try { JSONObject(crypt(raw as String, decrypt = true)) } catch (_: Exception) { throw XiaodingApiException("校钉登录响应无法解密") }
        val user = fields(decoded.getJSONObject("user"), "guid,uid,alias,fullName,sex,phone,studentNumber")
        require(!user.has("phone") || user.optString("phone") == phone) { "校钉返回的账号与登录手机号不一致" }
        val id = XiaodingIdentity.fromJson(JSONObject().put("token", decoded.getString("access_token")).put("user", user).put("wallet", JSONObject()))
        wallet(id)
        return id
    }
    suspend fun wallet(identity: XiaodingIdentity): JSONObject {
        val value = obj(request("/payment/service/wallet/outside/${segment(identity.user.getString("guid"))}", identity = identity))
        require(!value.has("userGuid") || value.optString("userGuid") == identity.user.getString("guid")) { "校钉钱包归属不一致" }
        segment(value.getString("guid")); value.getString("money").toBigDecimal()
        identity.wallet = fields(value, "guid,money,consumeEnterpriseGuid,consumeEnterpriseName,consumeEnterpriseAlias,oldMoney")
        return identity.wallet
    }
    suspend fun projects(identity: XiaodingIdentity): List<JSONObject> {
        val data = request("/singleroom/service/project/fuzzy", data = JSONObject().put("status", "1").put("inspectLocation", "like,0").put("pageSize", 3000), identity = identity) as? JSONArray
            ?: throw XiaodingApiException("校钉项目列表格式有变")
        return (0 until data.length()).map { fields(data.getJSONObject(it), "guid,name,enterpriseGuid,enterpriseName,enterpriseAlias,codeNo,city,cityCode,status,moneyPointLength") }
    }
    suspend fun selectProject(identity: XiaodingIdentity, project: JSONObject): XiaodingIdentity {
        val value = obj(request("/singleroom/service/project/detail/${segment(project.getString("guid"))}", identity = identity))
        require(value.getString("guid") == project.getString("guid") && value.getInt("status") == 1)
        segment(value.getString("enterpriseGuid")); require(value.getLong("codeNo") > 0)
        identity.project = fields(value, "guid,name,enterpriseGuid,enterpriseName,enterpriseAlias,codeNo,city,cityCode,status,moneyPointLength")
        wallet(identity)
        return identity
    }
    fun availableMoney(identity: XiaodingIdentity): BigDecimal {
        val project = identity.project ?: return BigDecimal.ZERO
        val owner = identity.wallet.optString("consumeEnterpriseGuid")
        return if (owner.isBlank() || owner.equals(project.getString("enterpriseGuid"), true)) identity.wallet.getString("money").toBigDecimal() else BigDecimal.ZERO
    }
    fun maximumDeposit(identity: XiaodingIdentity, device: JSONObject): BigDecimal {
        val rate = device.getString("rateOne").toBigDecimal().movePointLeft(3)
        val coefficient = device.getString("mortgageCoefficient").toBigDecimal()
        require(rate > BigDecimal.ZERO && coefficient > BigDecimal.ZERO) { "平台费率或预付系数无效" }
        return rate.multiply(BigDecimal(60)).multiply(coefficient).setScale(2, RoundingMode.HALF_UP)
            .min(availableMoney(identity).setScale(2, RoundingMode.DOWN)).max(BigDecimal.ZERO)
    }
    suspend fun device(identity: XiaodingIdentity, device: LifeDevice): JSONObject {
        require(device.provider == LifeProvider.XIAODING && device.id.matches(Regex("[A-F0-9]{12}")))
        val project = identity.project ?: throw XiaodingApiException("请先选择校钉项目")
        val query = JSONObject().put("enterpriseGuid", project.getString("enterpriseGuid")).put("deviceCode", device.id).put("producerCode", "107001").put("status", "1")
        for (drinking in listOf(true, false)) {
            val list = request(if (drinking) "/drinking/service/terminal/fuzzy" else "/singleroom/service/water/fuzzy", data = query, identity = identity) as? JSONArray
                ?: throw XiaodingApiException("校钉设备列表格式有变")
            val matching = (0 until list.length()).map { list.getJSONObject(it) }.filter { it.optString("deviceCode").replace(":", "").equals(device.id, true) }
            require(matching.size <= 1) { "同一码对应多个校钉设备，请在官方App核对" }
            if (matching.isNotEmpty()) {
                val guid = segment(matching.single().getString("guid"))
                val value = obj(request(if (drinking) "/drinking/service/terminal/$guid" else "/singleroom/service/water/detail/$guid", identity = identity))
                require(value.getString("guid") == guid && value.optString("deviceCode").replace(":", "").equals(device.id, true) && value.getInt("status") == 1)
                require(value.getString("enterpriseGuid") == project.getString("enterpriseGuid") && value.getString("projectGuid") == project.getString("guid")) { "设备与当前项目不一致" }
                require(value.getString("producerCode") == "107001")
                return value.put("_drinking", drinking)
            }
        }
        throw XiaodingApiException("当前项目未找到此校钉设备")
    }
    private fun consumeRoot(drinking: Boolean) = if (drinking) "/drinking/service/consume" else "/singleroom/service/water-consume"
    suspend fun userWaterState(identity: XiaodingIdentity, drinking: Boolean): JSONObject? = request(consumeRoot(drinking) + "/water-state",
        data = JSONObject().put("userGuid", segment(identity.wallet.getString("guid"))), identity = identity)?.let(::obj)
    suspend fun waterDetail(identity: XiaodingIdentity, consumeGuid: String, drinking: Boolean): JSONObject =
        obj(request(consumeRoot(drinking) + "/detail/${segment(consumeGuid)}", identity = identity))
    fun prepareOpenWater(identity: XiaodingIdentity, device: JSONObject, deviceOrderNo: String, deposit: BigDecimal, status: XiaodingProtocol.DeviceStatus): JSONObject {
        val project = identity.project ?: throw XiaodingApiException("请先选择校钉项目")
        require(status.charge == 0 && status.supportsStart && status.projectNo == project.getLong("codeNo"))
        require(device.getString("projectGuid") == project.getString("guid") && device.getString("enterpriseGuid") == project.getString("enterpriseGuid"))
        require(deposit > BigDecimal.ZERO && deposit.scale() <= 2 && deposit <= availableMoney(identity)) { "本次预授权金额超过可用余额" }
        require(deposit <= maximumDeposit(identity, device)) { "本次预授权金额超过此设备允许的上限" }
        require(deviceOrderNo.matches(Regex("[0-9]{14}")))
        val drinking = device.getBoolean("_drinking")
        val type = device.getString("typeCode")
        require(type == "1" || !drinking) { "当前只接入开水器和洗浴水表" }
        val rate = device.getString("rateOne").toBigDecimal().movePointLeft(3)
        val coefficient = device.getString("mortgageCoefficient").toBigDecimal()
        require(rate > BigDecimal.ZERO && coefficient > BigDecimal.ZERO && deposit > rate)
        val expected = deposit.divide(rate.multiply(coefficient), 0, RoundingMode.CEILING).intValueExact()
        val body = JSONObject().put("bizType", if (type == "1") "商品-开水器服务" else "商品-洗浴服务")
            .put("bizTypeCode", if (type == "1") "024207" else "024205").put("deposit", deposit).put("autoWalletPay", 1)
            .put("expected", expected).put("money", BigDecimal.ZERO).put("moneyPointLength", project.optInt("moneyPointLength", 2))
            .put("projectGuid", project.getString("guid")).put("projectWaterMeterGuid", device.getString("guid"))
            .put("terminalGuid", device.getString("guid")).put("projectNo", status.projectNo).put("deviceOrderNo", deviceOrderNo)
            .put("deviceVersion", status.version).put("tacTimes", XiaodingProtocol.hex(status.tac)).put("metadata", "")
            .put("userGuid", identity.wallet.getString("guid")).put("userUid", identity.user.getLong("uid"))
            .put("userAlias", identity.user.optString("alias")).put("userName", identity.user.optString("fullName"))
            .put("userSex", identity.user.optInt("sex", 3)).put("userPhone", identity.user.optString("phone"))
            .put("studentNumber", identity.user.optString("studentNumber")).put("source", "安卓").put("sourceCode", "021002")
            .put("softVersion", "CWNU-0.7").put("remark", "在${project.optString("enterpriseName")}【${device.optString("projectHouseName")}】${if (type == "1") "开水器服务" else "洗浴服务"}")
        for (name in listOf("city", "cityCode", "enterpriseAlias", "enterpriseGuid", "enterpriseName")) body.put(name, project.optString(name))
        for (name in listOf("producer", "producerCode")) body.put(name, device.getString(name))
        return body
    }
    suspend fun openWater(identity: XiaodingIdentity, device: JSONObject, deviceOrderNo: String, deposit: BigDecimal, status: XiaodingProtocol.DeviceStatus): JSONObject {
        val body = prepareOpenWater(identity, device, deviceOrderNo, deposit, status)
        return obj(request(consumeRoot(device.getBoolean("_drinking")) + "/open", "POST", body, identity))
    }
    suspend fun settleWater(identity: XiaodingIdentity, consumeGuid: String, drinking: Boolean, status: XiaodingProtocol.DeviceStatus, record: XiaodingProtocol.Consumption): JSONObject {
        require(record.userUid == identity.user.getLong("uid") && record.projectNo == identity.project?.getLong("codeNo") && record.deviceNo == status.deviceNo)
        require(record.milliYuan > 0) { "零金额记录请在校钉官方App处理" }
        val body = JSONObject().put("guid", segment(consumeGuid)).put("userGuid", segment(identity.wallet.getString("guid")))
            .put("amount", BigDecimal.valueOf(record.milliYuan, 3)).put("metadata", XiaodingProtocol.hex(record.raw))
            .put("deviceVersion", status.version).put("tacTimes", XiaodingProtocol.hex(status.tac))
        return obj(request(consumeRoot(drinking) + "/consume-close", "PATCH", body, identity, form = true))
    }
}
