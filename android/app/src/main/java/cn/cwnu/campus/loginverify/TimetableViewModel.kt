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

internal data class TimetableUiState(
    val loading: Boolean = true,
    val importVisible: Boolean = false,
    val terms: List<TimetableDatabase.TermRow> = emptyList(),
    val data: TimetableImport? = null,
    val preview: TimetableImport? = null,
    val changes: String = "",
    val week: Int = 1,
    val message: String = "正在读取本机课表…",
) {
    // A bridge request returns its own receipt. Do not replace the last sync
    // result with a second clear notification in the WebView.
    fun afterClear(success: Boolean, reportToScreen: Boolean): TimetableUiState =
        if (success) TimetableUiState(loading = false, message = if (reportToScreen) "已清除本机保存的全部账户课表。" else "")
        else copy(loading = false, message = if (reportToScreen) "本机课表清理失败，请重试。" else message)
}

internal class TimetableViewModel(application: Application) : AndroidViewModel(application) {
    private val repository = TimetableRepository(application)
    private val mutableState = MutableStateFlow(TimetableUiState())
    val state = mutableState.asStateFlow()
    private var generation = 0
    private var operation: Job? = null

    init { load() }

    private fun load(accountId: String? = null, termId: String? = null) {
        operation?.cancel()
        val current = ++generation
        mutableState.value = mutableState.value.copy(loading = true)
        operation = viewModelScope.launch {
            try {
                val (terms, data) = withContext(Dispatchers.IO) {
                    val terms = repository.terms()
                    val term = terms.find { it.accountId == accountId && it.termId == termId } ?: terms.firstOrNull()
                    terms to term?.let { repository.read(it.accountId, it.termId) }
                }
                if (current != generation) return@launch
                mutableState.value = TimetableUiState(loading = false, terms = terms, data = data,
                    week = data?.let { AcademicDates.currentWeek(it.semester) } ?: 1,
                    message = if (data == null) "从学校学生课表导入后，即可离线按周查看。" else "课表保存在本机，可离线查看。")
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { if (current == generation) mutableState.value = mutableState.value.copy(loading = false, message = "本机课表读取失败，请重试。") }
        }
    }

    fun selectTerm(term: TimetableDatabase.TermRow) { if (!mutableState.value.loading) load(term.accountId, term.termId) }
    fun week(value: Int) { mutableState.value.data?.let { mutableState.value = mutableState.value.copy(week = value.coerceIn(1, it.semester.weekCount)) } }
    fun openImport() {
        if (mutableState.value.loading) return
        operation?.cancel(); generation++
        mutableState.value = mutableState.value.copy(importVisible = true, preview = null)
    }
    fun cancelImport() {
        operation?.cancel(); generation++
        mutableState.value = mutableState.value.copy(loading = false, importVisible = false, preview = null, message = "导入已取消，原有课表保留。")
    }
    fun receive(text: String) {
        operation?.cancel()
        val current = ++generation
        mutableState.value = mutableState.value.copy(importVisible = false, loading = true, message = "已返回应用，正在校验学校课表…")
        operation = viewModelScope.launch {
            try {
                val data = withContext(Dispatchers.Default) { TimetableParser.parse(text) }
                val previous = withContext(Dispatchers.IO) { repository.read(data.accountId, data.semester.id) }
                val changes = if (previous == null) "首次导入此账户的该学期课表。" else {
                    val before = previous.courses.associateBy { it.id }
                    val after = data.courses.associateBy { it.id }
                    val added = after.keys.count { it !in before }
                    val removed = before.keys.count { it !in after }
                    val changed = after.values.count { c -> before[c.id]?.let { old -> old != c } == true }
                    val beforeSessions = previous.sessions.associateBy { it.id }
                    val afterSessions = data.sessions.associateBy { it.id }
                    val affected = (beforeSessions.keys + afterSessions.keys).count { beforeSessions[it] != afterSessions[it] }
                    "课程新增 $added 门、移除 $removed 门、信息变化 $changed 门；排课变化 $affected 条。"
                }
                if (current == generation) mutableState.value = mutableState.value.copy(loading = false, preview = data, changes = changes,
                    message = "读取完成，请核对后确认保存。")
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { if (current == generation) mutableState.value = mutableState.value.copy(loading = false,
                message = "学校课表数据校验失败，未更改本机课表。请重新进入学生课表后导入。") }
        }
    }

    fun confirm() {
        val data = mutableState.value.preview ?: return
        if (mutableState.value.loading) return
        val current = ++generation
        mutableState.value = mutableState.value.copy(loading = true)
        operation = viewModelScope.launch {
            try {
                withContext(Dispatchers.IO) { repository.replace(data) }
                if (current == generation) load(data.accountId, data.semester.id)
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { if (current == generation) mutableState.value = mutableState.value.copy(loading = false, preview = null,
                message = "课表未能保存，可能已有更新版本；原有完整课表保留。") }
        }
    }

    fun clear(reportToScreen: Boolean = true): Deferred<Boolean>? {
        if (mutableState.value.loading) return null
        operation?.cancel()
        val current = ++generation
        mutableState.value = mutableState.value.copy(loading = true)
        return viewModelScope.async {
            try {
                withContext(Dispatchers.IO) { repository.clear() }
                if (current != generation) return@async false
                mutableState.value = mutableState.value.afterClear(success = true, reportToScreen = reportToScreen)
                true
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) {
                if (current == generation) mutableState.value = mutableState.value.afterClear(success = false, reportToScreen = reportToScreen)
                false
            }
        }.also { operation = it }
    }
    override fun onCleared() { operation?.cancel(); repository.close(); super.onCleared() }
}
