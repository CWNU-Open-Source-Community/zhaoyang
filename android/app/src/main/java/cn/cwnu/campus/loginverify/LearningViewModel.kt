package cn.cwnu.campus.loginverify

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.async
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

internal data class LearningUiState(
    val loading: Boolean = true,
    val importVisible: Boolean = false,
    val snapshots: List<LearningSnapshot> = emptyList(),
    val accountId: String? = null,
    val message: String = "正在读取本机学习通列表…",
)

internal class LearningViewModel(application: Application) : AndroidViewModel(application) {
    private val repository = LearningRepository(application)
    private val mutableState = MutableStateFlow(LearningUiState())
    val state = mutableState.asStateFlow()
    private var generation = 0
    private var operation: Job? = null
    private var pendingSync = false
    init { load() }

    private fun load(preferred: String? = null, resultMessage: String? = null) {
        val current = ++generation
        mutableState.value = mutableState.value.copy(loading = true)
        operation = viewModelScope.launch {
            try {
                val saved = withContext(Dispatchers.IO) { repository.read() }
                if (current == generation) {
                    mutableState.value = LearningUiState(loading = false, snapshots = saved,
                        accountId = preferred?.takeIf { id -> saved.any { it.accountId == id } } ?: saved.firstOrNull()?.accountId,
                        message = resultMessage ?: if (saved.isEmpty()) "登录后自动同步课程目录中的作业。" else "显示本机已保存的课程作业；状态以最后同步时为准。")
                    if (pendingSync) { pendingSync = false; openImport() }
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { if (current == generation) mutableState.value = mutableState.value.copy(loading = false, message = "本机学习通列表读取失败，可重试导入。") }
        }
    }
    fun account(id: String) { if (mutableState.value.snapshots.any { it.accountId == id }) mutableState.value = mutableState.value.copy(accountId = id) }
    fun requestSync() {
        if (mutableState.value.importVisible) return
        if (mutableState.value.loading) pendingSync = true else openImport()
    }
    fun openImport() {
        if (mutableState.value.loading) return
        operation?.cancel(); generation++
        mutableState.value = mutableState.value.copy(importVisible = true)
    }
    fun cancelImport() {
        if (mutableState.value.loading) return
        operation?.cancel(); generation++
        mutableState.value = mutableState.value.copy(importVisible = false, message = "同步已取消，本机原有课程保留。")
    }
    fun receive(batch: LearningBatch) {
        operation?.cancel()
        val current = ++generation
        mutableState.value = mutableState.value.copy(importVisible = false, loading = true, message = "正在校验并保存同步结果…")
        operation = viewModelScope.launch {
            try {
                var savedCount = 0
                var preferred: String? = null
                val failed = batch.failures.toMutableList()
                for (read in batch.reads) {
                    try {
                        val data = withContext(Dispatchers.Default) { LearningParser.parse(read.text, read.identity) }
                        withContext(Dispatchers.IO) { repository.merge(data) }
                        preferred = data.accountId; savedCount++
                    } catch (cancelled: CancellationException) { throw cancelled }
                    catch (_: Exception) { failed.add("课程 ${read.identity.courseId}") }
                }
                if (current == generation) load(preferred, "已同步目录可见课程 ${batch.total} 门：成功 $savedCount 门，失败 ${failed.size} 门。" +
                    if (failed.isEmpty()) "" else "失败课程保留原有数据：${failed.joinToString("、")}")
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { if (current == generation) mutableState.value = mutableState.value.copy(loading = false,
                message = "同步结果处理失败，未成功写入的课程保留原有数据。") }
        }
    }
    fun clear(): Deferred<Boolean>? {
        if (mutableState.value.loading) return null
        operation?.cancel()
        val current = ++generation
        mutableState.value = mutableState.value.copy(loading = true)
        return viewModelScope.async {
            try {
                withContext(Dispatchers.IO) { repository.clear() }
                if (current != generation) return@async false
                mutableState.value = LearningUiState(loading = false, message = "已清除本机学习通列表。")
                true
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) {
                if (current == generation) mutableState.value = mutableState.value.copy(loading = false, message = "本机列表清理失败，请重试。")
                false
            }
        }.also { operation = it }
    }
    override fun onCleared() { operation?.cancel(); repository.close(); super.onCleared() }
}
