package cn.cwnu.campus.loginverify

import android.annotation.SuppressLint
import android.content.Context
import android.net.Uri
import android.net.http.SslError
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.ScriptHandler
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.ByteArrayInputStream
import java.net.URI
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject

/** Official pages have no access to ChaoyangNative. No signed target is returned to React. */
internal object OfficialFeaturePolicy {
    fun allowsCampus(url: String?): Boolean = AcademicPolicy.allowsNavigation(url)
    fun allowsLearning(url: String?): Boolean = LearningPolicy.allowsResource(url)
    fun allowsPublic(url: String?): Boolean = AcademicPolicy.allowsNavigation(url) || try {
        URI(url.orEmpty()).let { it.scheme == "https" && it.host in setOf("scswiki.com", "www.scswiki.com") &&
            it.rawUserInfo == null && (it.port == -1 || it.port == 443) }
    } catch (_: Exception) { false }
    fun bootstrap(url: String?): Boolean = try {
        val uri = URI(url.orEmpty())
        uri.scheme == "https" && uri.host == "mobile.cwnu.edu.cn" && uri.rawUserInfo == null &&
            (uri.port == -1 || uri.port == 443) && uri.path == "/plat/shouyeUser" && uri.rawQuery == null
    } catch (_: Exception) { false }
}

internal object CampusOfficialTarget {
    suspend fun resolve(token: String, service: String): String = withContext(Dispatchers.IO) {
        val code = requireNotNull(NativeBridgePolicy.services[service]) { "学校服务入口无效。" }
        // Validate the saved main session before handing it to the official service.
        CampusApi().snapshot(token)
        val client = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
            .callTimeout(15, TimeUnit.SECONDS).build()
        val url = "${LoginPolicy.SCHOOL_ORIGIN}/berserker-app/app/getAllApps?platType=h5&userType=user&synAccessSource=h5"
        val app = client.newCall(Request.Builder().url(url).header("synjones-auth", "bearer $token").header("synAccessSource", "h5").build()).execute().use { response ->
            check(response.code == 200) { "学校服务目录暂时无法读取，请重新连接校园卡。" }
            val body = checkNotNull(response.body)
            val bytes = body.byteStream().use { input ->
                val output = java.io.ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                while (true) {
                    val size = input.read(buffer); if (size < 0) break
                    check(output.size() + size <= 2 * 1024 * 1024) { "学校目录返回过大。" }
                    output.write(buffer, 0, size)
                }
                output.toByteArray()
            }
            check(bytes.size <= 2 * 1024 * 1024) { "学校目录返回过大。" }
            val result = JSONObject(bytes.toString(Charsets.UTF_8))
            check(result.optInt("code") == 200 && result.optBoolean("success", true)) { "学校服务目录暂不可用。" }
            val entries = result.getJSONArray("data")
            (0 until entries.length()).map { entries.getJSONObject(it) }.firstOrNull { it.optString("appCode") == code }
                ?: error("学校目录尚未提供此服务。")
        }
        val own = app.optString("flagIsSelfApp") == "0"
        val website = app.optString("website")
        check(website.isNotBlank()) { "学校目录没有提供服务地址。" }
        val target = if (own) URI(LoginPolicy.SCHOOL_ORIGIN).resolve(website).toString() else "${LoginPolicy.SCHOOL_ORIGIN}/berserker-base/redirect"
        check(URI(target).let { it.scheme == "https" && it.host == "mobile.cwnu.edu.cn" && it.rawUserInfo == null && it.port == -1 }) { "学校服务地址已变化。" }
        val builder = Uri.parse(target).buildUpon().appendQueryParameter("appId", app.getString("bh"))
            .appendQueryParameter("loginFrom", "h5").appendQueryParameter("synAccessSource", "h5")
            .appendQueryParameter("synjones-auth", token)
        if (!own) builder.appendQueryParameter("type", "app")
        if (app.optString("supportSchedule") == "1" || app.optJSONArray("combinedComponentList")?.length()?.let { it > 0 } == true)
            app.optString("nodeId").takeIf { it.isNotBlank() && it != "null" }?.let { builder.appendQueryParameter("nodeId", it) }
        builder.build().toString()
    }
}

@SuppressLint("SetJavaScriptEnabled")
internal class OfficialFeatureSession(context: Context, target: String, token: String? = null, private val public: Boolean = false, private val status: (String) -> Unit) {
    private val campus = token != null
    private var seed: String? = token
    private var startupScript: ScriptHandler? = null
    private var destroyed = false
    private fun allowed(url: String?): Boolean = when { public -> OfficialFeaturePolicy.allowsPublic(url); campus -> OfficialFeaturePolicy.allowsCampus(url); else -> OfficialFeaturePolicy.allowsLearning(url) }
    val webView = WebView(context).apply {
        settings.apply {
            javaScriptEnabled = true; domStorageEnabled = true
            allowFileAccess = false; allowContentAccess = false
            @Suppress("DEPRECATION")
            allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION")
            allowUniversalAccessFromFileURLs = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(false); javaScriptCanOpenWindowsAutomatically = false; setGeolocationEnabled(false)
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
        webChromeClient = object : WebChromeClient() { override fun onPermissionRequest(request: PermissionRequest) { request.deny() } }
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val blocked = !allowed(request.url.toString())
                if (blocked && request.isForMainFrame) status("此跳转超出已接入的官方 HTTPS 页面。")
                return blocked
            }
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                if (allowed(request.url.toString())) null else WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            override fun onPageFinished(view: WebView, url: String?) {
                val currentSeed = seed
                if (!destroyed && currentSeed != null && OfficialFeaturePolicy.bootstrap(url) && OfficialFeaturePolicy.bootstrap(view.url)) {
                    seed = null
                    startupScript?.remove(); startupScript = null
                    // The origin and exact bootstrap document are checked again inside the renderer.
                    val script = "if(location.origin==='https://mobile.cwnu.edu.cn'&&location.pathname==='/plat/shouyeUser'){sessionStorage.setItem('access_token',${JSONObject.quote(currentSeed)});sessionStorage.setItem('agentType','h5');location.replace(${JSONObject.quote(target)});true}else{false}"
                    view.evaluateJavascript(script) { if (it != "true") status("学校页面已跳转，请返回后重新连接校园卡。") }
                } else if (seed != null) status("请先在学校页面完成认证，再返回朝阳重试。")
                else status("")
            }
            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) { handler.cancel(); status("官方页面证书校验失败，连接已取消。") }
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) { if (request.isForMainFrame) status("官方页面未能加载，请检查网络后重试。") }
            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, error: WebResourceResponse) { if (request.isForMainFrame) status("官方页面暂时不可用，请稍后重试。") }
        }
    }
    init {
        check(allowed(target))
        if (token != null && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            // Install before the school app checks its session; only this exact school document receives it.
            startupScript = WebViewCompat.addDocumentStartJavaScript(webView,
                "if(window===window.top&&location.origin==='https://mobile.cwnu.edu.cn'&&location.pathname==='/plat/shouyeUser'){sessionStorage.setItem('access_token',${JSONObject.quote(token)});sessionStorage.setItem('agentType','h5');}",
                setOf(LoginPolicy.SCHOOL_ORIGIN))
        }
        webView.loadUrl(if (campus) "${LoginPolicy.SCHOOL_ORIGIN}/plat/shouyeUser" else target)
    }
    fun destroy() { destroyed = true; seed = null; startupScript?.remove(); startupScript = null; webView.stopLoading(); webView.destroy() }
}
