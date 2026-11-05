package cn.cwnu.campus.loginverify;

import androidx.annotation.NonNull;
import androidx.room.Dao;
import androidx.room.Database;
import androidx.room.Entity;
import androidx.room.ForeignKey;
import androidx.room.Index;
import androidx.room.Insert;
import androidx.room.OnConflictStrategy;
import androidx.room.Query;
import androidx.room.RoomDatabase;
import androidx.room.Transaction;
import java.util.List;

@Database(entities = {TimetableDatabase.AccountRow.class, TimetableDatabase.TermRow.class,
        TimetableDatabase.CourseRow.class, TimetableDatabase.SessionRow.class, TimetableDatabase.UnitRow.class},
        version = 1, exportSchema = false)
public abstract class TimetableDatabase extends RoomDatabase {
    public abstract TimetableDao timetable();

    @Entity(tableName = "academic_accounts", primaryKeys = {"accountId"})
    public static class AccountRow { @NonNull public String accountId = ""; }

    @Entity(tableName = "academic_terms", primaryKeys = {"accountId", "termId"},
            foreignKeys = @ForeignKey(entity = AccountRow.class, parentColumns = "accountId", childColumns = "accountId", onDelete = ForeignKey.CASCADE))
    public static class TermRow {
        @NonNull public String accountId = "";
        @NonNull public String termId = "";
        @NonNull public String name = "";
        @NonNull public String startDate = "";
        @NonNull public String endDate = "";
        public int weekCount;
        public int currentWeek;
        public long importedAt;
    }

    @Entity(tableName = "academic_courses", primaryKeys = {"accountId", "termId", "id"},
            foreignKeys = @ForeignKey(entity = TermRow.class, parentColumns = {"accountId", "termId"},
                    childColumns = {"accountId", "termId"}, onDelete = ForeignKey.CASCADE))
    public static class CourseRow {
        @NonNull public String accountId = "";
        @NonNull public String termId = "";
        @NonNull public String id = "";
        @NonNull public String code = "";
        @NonNull public String name = "";
        public Double credits;
        @NonNull public String teachers = "[]";
        @NonNull public String state = "";
        public boolean published;
    }

    @Entity(tableName = "academic_sessions", primaryKeys = {"accountId", "termId", "id"},
            indices = @Index({"accountId", "termId", "courseId"}),
            foreignKeys = @ForeignKey(entity = CourseRow.class, parentColumns = {"accountId", "termId", "id"},
                    childColumns = {"accountId", "termId", "courseId"}, onDelete = ForeignKey.CASCADE))
    public static class SessionRow {
        @NonNull public String accountId = "";
        @NonNull public String termId = "";
        @NonNull public String id = "";
        @NonNull public String courseId = "";
        @NonNull public String groupId = "";
        @NonNull public String date = "";
        public int week;
        public int weekday;
        public int startUnit;
        public int endUnit;
        @NonNull public String startTime = "";
        @NonNull public String endTime = "";
        public String room;
        @NonNull public String teachers = "[]";
        @NonNull public String kind = "";
    }

    @Entity(tableName = "academic_units", primaryKeys = {"accountId", "termId", "unitIndex"},
            foreignKeys = @ForeignKey(entity = TermRow.class, parentColumns = {"accountId", "termId"},
                    childColumns = {"accountId", "termId"}, onDelete = ForeignKey.CASCADE))
    public static class UnitRow {
        @NonNull public String accountId = "";
        @NonNull public String termId = "";
        public int unitIndex;
        @NonNull public String startTime = "";
        @NonNull public String endTime = "";
    }

    @Dao
    public abstract static class TimetableDao {
        @Query("SELECT * FROM academic_terms ORDER BY importedAt DESC, termId DESC")
        public abstract List<TermRow> terms();
        @Query("SELECT * FROM academic_terms WHERE accountId=:accountId AND termId=:termId")
        public abstract TermRow term(String accountId, String termId);
        @Query("SELECT * FROM academic_courses WHERE accountId=:accountId AND termId=:termId ORDER BY name")
        public abstract List<CourseRow> courses(String accountId, String termId);
        @Query("SELECT * FROM academic_sessions WHERE accountId=:accountId AND termId=:termId ORDER BY date, startUnit")
        public abstract List<SessionRow> sessions(String accountId, String termId);
        @Query("SELECT * FROM academic_units WHERE accountId=:accountId AND termId=:termId ORDER BY unitIndex")
        public abstract List<UnitRow> units(String accountId, String termId);
        @Insert(onConflict = OnConflictStrategy.IGNORE) public abstract void insertAccount(AccountRow row);
        @Insert public abstract void insertTerm(TermRow row);
        @Insert public abstract void insertCourses(List<CourseRow> rows);
        @Insert public abstract void insertSessions(List<SessionRow> rows);
        @Insert public abstract void insertUnits(List<UnitRow> rows);
        @Query("DELETE FROM academic_terms WHERE accountId=:accountId AND termId=:termId")
        public abstract void deleteTerm(String accountId, String termId);
        @Query("DELETE FROM academic_accounts") public abstract void clearAccounts();

        /** One account+semester changes together; a failed insert rolls the previous import back. */
        @Transaction
        public void replace(AccountRow account, TermRow term, List<CourseRow> courses, List<SessionRow> sessions, List<UnitRow> units) {
            TermRow previous = term(term.accountId, term.termId);
            if (previous != null && previous.importedAt >= term.importedAt) throw new IllegalStateException("STALE_IMPORT");
            insertAccount(account);
            deleteTerm(term.accountId, term.termId);
            insertTerm(term);
            insertCourses(courses);
            insertSessions(sessions);
            insertUnits(units);
        }
    }
}
