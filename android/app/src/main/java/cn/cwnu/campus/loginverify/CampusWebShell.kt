package cn.cwnu.campus.loginverify

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.ByteArrayInputStream
import org.json.JSONObject

@SuppressLint("SetJavaScriptEnabled")
internal class CampusWebShell(context: Context, private val onRequest: (NativeBridgePolicy.Request, (Any?, String?) -> Unit) -> Unit) {
    private var destroyed = false
    private var ready = false
    private var snapshot: JSONObject? = null
    private val loader = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context)).build()
    val webView = WebView(context).apply {
        setBackgroundColor(0xFFF7F3EC.toInt())
        settings.apply {
            javaScriptEnabled = true; domStorageEnabled = true
            allowFileAccess = false; allowContentAccess = false
            @Suppress("DEPRECATION")
            allowFileAccessFromFileURLs = false
            @Suppress("DEPRECATION")
            allowUniversalAccessFromFileURLs = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false; setSupportMultipleWindows(false); setGeolocationEnabled(false)
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(this, false)
        webChromeClient = object : WebChromeClient() { override fun onPermissionRequest(request: PermissionRequest) { request.deny() } }
        webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = !NativeBridgePolicy.isDocument(request.url.toString())
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                if (!NativeBridgePolicy.isAsset(request.url.toString())) return blocked()
                val response = loader.shouldInterceptRequest(request.url) ?: return blocked()
                response.responseHeaders = (response.responseHeaders ?: emptyMap()) + mapOf(
                    "Content-Security-Policy" to "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
                    "X-Content-Type-Options" to "nosniff", "Cache-Control" to "no-store", "Referrer-Policy" to "no-referrer")
                return response
            }
            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) { ready = false }
            override fun onPageFinished(view: WebView, url: String?) {
                ready = NativeBridgePolicy.isDocument(url)
                snapshot?.let(::update)
            }
        }
    }
    init {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(webView, "ChaoyangNative", setOf(NativeBridgePolicy.ORIGIN)) { _, message, origin, mainFrame, _ ->
                if (destroyed || !NativeBridgePolicy.acceptsMessage(origin.toString(), mainFrame, webView.url)) return@addWebMessageListener
                val request = try { NativeBridgePolicy.parse(message.data.orEmpty()) } catch (_: Exception) { return@addWebMessageListener }
                var replied = false
                onRequest(request) { result, error ->
                    if (!replied) {
                        replied = true
                        emit(JSONObject().put("id", request.id).put("ok", error == null).apply {
                            if (error == null) put("result", result ?: JSONObject.NULL) else put("error", error)
                        })
                    }
                }
            }
            webView.loadUrl(NativeBridgePolicy.ENTRY)
        } else {
            // Never fall back to an origin-blind addJavascriptInterface bridge.
            webView.loadDataWithBaseURL(null, "<meta name='viewport' content='width=device-width'><p>请更新系统 Android WebView 后重新打开朝阳。</p>", "text/html", "UTF-8", null)
        }
    }
    fun update(value: JSONObject) { snapshot = value; if (ready) emit(JSONObject().put("event", "state").put("data", value)) }
    fun emit(message: JSONObject) {
        if (destroyed || !NativeBridgePolicy.isDocument(webView.url)) return
        val literal = JSONObject.quote(message.toString())
        webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('chaoyang-native-message',{detail:JSON.parse($literal)}));", null)
    }
    fun back(onRoot: () -> Unit) {
        webView.evaluateJavascript("Boolean(window.__chaoyangHandleBack && window.__chaoyangHandleBack())") { if (it != "true") onRoot() }
    }
    fun destroy() { destroyed = true; ready = false; snapshot = null; webView.stopLoading(); webView.destroy() }
    private fun blocked() = WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
}
