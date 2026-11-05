package cn.cwnu.campus.loginverify

import android.app.Application
import android.webkit.CookieManager
import android.webkit.WebStorage
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlin.coroutines.resume

internal data class CampusUiState(
    val busy: Boolean = false,
    val loginVisible: Boolean = false,
    val snapshot: CampusSnapshot? = null,
    val message: String = "登录学校统一认证后，查看本人校园卡余额。",
)

internal class CampusViewModel(application: Application) : AndroidViewModel(application) {
    private val store = SessionStore(application)
    private val api = CampusApi()
    private val mutableState = MutableStateFlow(CampusUiState(busy = true, message = "正在恢复学校会话…"))
    val state = mutableState.asStateFlow()
    private var token: String? = null
    private var operation: Job? = null
    private var generation = 0

    init {
        val current = generation
        operation = viewModelScope.launch {
            val saved = try { withContext(Dispatchers.IO) { store.load() } }
            catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) {
                try { withContext(Dispatchers.IO) { store.clear() } } catch (_: Exception) { }
                if (current == generation) mutableState.value = CampusUiState(message = "本机保存的会话无法恢复，请重新登录。")
                return@launch
            }
            if (current != generation) return@launch
            if (saved == null) mutableState.value = CampusUiState()
            else verify(saved, current, persist = false, reopenOnExpiry = true)
        }
    }

    fun openLogin() {
        operation?.cancel()
        generation++
        mutableState.value = CampusUiState(loginVisible = true)
    }

    fun closeLogin() {
        generation++
        mutableState.value = CampusUiState(message = "登录已取消，可再次打开学校统一认证。")
    }

    fun acceptLoginToken(candidate: String) {
        if (!LoginPolicy.acceptsToken(candidate)) return
        operation?.cancel()
        val current = ++generation
        mutableState.value = CampusUiState(busy = true, message = "学校认证已返回，正在查询本人校园卡…")
        operation = viewModelScope.launch { verify(candidate, current, persist = true, reopenOnExpiry = false) }
    }

    fun refresh() {
        val active = token ?: run { openLogin(); return }
        operation?.cancel()
        val current = ++generation
        mutableState.value = CampusUiState(busy = true, message = "正在向学校查询最新余额…")
        operation = viewModelScope.launch { verify(active, current, persist = false, reopenOnExpiry = true) }
    }

    /** Available only to native official-page sessions; never part of a web snapshot. */
    fun officialToken(): String? = token

    private suspend fun verify(candidate: String, current: Int, persist: Boolean, reopenOnExpiry: Boolean) {
        try {
            val snapshot = api.snapshot(candidate)
            if (current != generation) return
            var saved = true
            if (persist) {
                saved = try { withContext(Dispatchers.IO) { store.save(candidate) }; true }
                catch (cancelled: CancellationException) { throw cancelled }
                catch (_: Exception) { false }
            }
            if (current != generation) return
            token = candidate
            mutableState.value = CampusUiState(snapshot = snapshot,
                message = if (!saved) "余额已读取，但无法加密保存会话；重开应用后可能需要重新登录。"
                else if (persist) "已连接学校，关闭后将尝试恢复本应用的登录会话。"
                else "已使用本应用保存的学校会话查询最新余额。")
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (failure: Exception) {
            if (current != generation) return
            val campusFailure = failure as? CampusFailure
            if (campusFailure?.requiresLogin == true) {
                token = null
                try { withContext(Dispatchers.IO) { store.clear() } }
                catch (cancelled: CancellationException) { throw cancelled }
                catch (_: Exception) {
                    if (current == generation) mutableState.value = CampusUiState(message = "学校会话已失效，本机旧会话清理失败，请使用退出登录后重试。")
                    return
                }
            } else if (!persist) {
                // Keep a restored session available for retry after temporary network failures.
                token = candidate
            }
            if (current == generation) mutableState.value = CampusUiState(
                loginVisible = campusFailure?.requiresLogin == true && reopenOnExpiry,
                message = campusFailure?.text ?: "校园卡查询失败，请稍后重试。",
            )
        }
    }

    fun logout() {
        operation?.cancel()
        val current = ++generation
        token = null
        mutableState.value = CampusUiState(busy = true, message = "正在退出本应用的学校会话…")
        operation = viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { store.clear() }
                val cookies = CookieManager.getInstance()
                suspendCancellableCoroutine { continuation ->
                    cookies.removeAllCookies {
                        if (continuation.isActive) continuation.resume(Unit)
                    }
                }
                WebStorage.getInstance().deleteAllData()
                withContext(Dispatchers.IO) { cookies.flush() }
                if (current == generation) mutableState.value = CampusUiState(message = "已退出本应用的学校会话，并清除本应用的登录凭据和网页 Cookie。")
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) {
                if (current == generation) mutableState.value = CampusUiState(message = "本机学校会话清理未完成，请再次点击退出登录。")
            }
        }
    }
}
