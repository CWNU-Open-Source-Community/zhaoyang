package cn.cwnu.campus.loginverify

import android.content.Context
import androidx.room.Room
import org.json.JSONArray

internal class TimetableRepository(context: Context, suppliedDatabase: TimetableDatabase? = null) {
    private val database = suppliedDatabase ?: Room.databaseBuilder(context.applicationContext, TimetableDatabase::class.java, "academic-timetable.db").build()
    private val dao = database.timetable()

    fun terms(): List<TimetableDatabase.TermRow> = dao.terms()

    fun read(accountId: String, termId: String): TimetableImport? = database.runInTransaction<TimetableImport?> {
        val term = dao.term(accountId, termId) ?: return@runInTransaction null
        TimetableImport(accountId, term.importedAt, AcademicTerm(termId, term.name, term.startDate, term.endDate, term.weekCount), term.currentWeek,
            dao.courses(accountId, termId).map { AcademicCourse(it.id, it.code, it.name, it.credits, names(it.teachers), it.state, it.published) },
            dao.sessions(accountId, termId).map { AcademicSession(it.id, it.courseId, it.groupId, it.date, it.week, it.weekday, it.startUnit, it.endUnit,
                it.startTime, it.endTime, it.room, names(it.teachers), it.kind) },
            dao.units(accountId, termId).map { AcademicUnit(it.unitIndex, it.startTime, it.endTime) })
    }

    fun replace(data: TimetableImport) {
        val account = TimetableDatabase.AccountRow().apply { accountId = data.accountId }
        val term = TimetableDatabase.TermRow().apply {
            accountId = data.accountId; termId = data.semester.id; name = data.semester.name
            startDate = data.semester.startDate; endDate = data.semester.endDate; weekCount = data.semester.weekCount
            currentWeek = data.currentWeek; importedAt = data.importedAt
        }
        val courses = data.courses.map { c -> TimetableDatabase.CourseRow().apply {
            accountId = data.accountId; termId = data.semester.id; id = c.id; code = c.code; name = c.name
            credits = c.credits; teachers = JSONArray(c.teachers).toString(); state = c.state; published = c.published
        } }
        val sessions = data.sessions.map { s -> TimetableDatabase.SessionRow().apply {
            accountId = data.accountId; termId = data.semester.id; id = s.id; courseId = s.courseId; groupId = s.groupId
            date = s.date; week = s.week; weekday = s.weekday; startUnit = s.startUnit; endUnit = s.endUnit
            startTime = s.startTime; endTime = s.endTime; room = s.room; teachers = JSONArray(s.teachers).toString(); kind = s.kind
        } }
        val units = data.units.map { u -> TimetableDatabase.UnitRow().apply {
            accountId = data.accountId; termId = data.semester.id; unitIndex = u.index; startTime = u.startTime; endTime = u.endTime
        } }
        dao.replace(account, term, courses, sessions, units)
    }

    fun clear() = dao.clearAccounts()
    fun close() = database.close()

    private fun names(json: String): List<String> = JSONArray(json).let { a -> (0 until a.length()).map { a.getString(it) } }
}
