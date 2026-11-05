package cn.cwnu.campus.loginverify

import org.junit.Assert.*
import org.junit.Test

class AcademicPolicyTest {
    @Test fun onlyKnownAcademicTimetableCanBeCaptured() {
        val table = "/student/for-std/course-table"
        assertTrue(AcademicPolicy.allowsCapture("https://jwxt.cwnu.edu.cn$table"))
        assertTrue(AcademicPolicy.allowsCapture("https://jwxt.cwnu.edu.cn:443$table/?semester=synthetic"))
        val vpn = "https://webvpn.cwnu.edu.cn" + AcademicPolicy.VPN_ACADEMIC.dropLast(1)
        assertTrue(AcademicPolicy.allowsCapture(vpn + table))
        assertTrue(AcademicPolicy.allowsCapture(vpn + table + "/"))
        for (url in listOf("http://jwxt.cwnu.edu.cn$table", "https://jwxt.cwnu.edu.cn:444$table",
            "https://jwxt.cwnu.edu.cn.evil.test$table", "https://evil.test@jwxt.cwnu.edu.cn$table",
            "https://jwxt.cwnu.edu.cn$table/get-data", "https://jwxt.cwnu.edu.cn/student/for-std/%63ourse-table",
            "https://jwxt.cwnu.edu.cn/student/for-std/other/../course-table", AcademicPolicy.VPN_ENTRY + table,
            "https://www.cwnu.edu.cn$table", "javascript:alert(1)", "file:///student/for-std/course-table")) {
            assertFalse(url, AcademicPolicy.allowsCapture(url))
        }
    }

    @Test fun academicNavigationIsSchoolHttpsAndDoesNotWidenCampusCardLogin() {
        assertTrue(AcademicPolicy.allowsNavigation(AcademicPolicy.VPN_ENTRY))
        assertTrue(AcademicPolicy.allowsNavigation("https://authserver.cwnu.edu.cn/authserver/login"))
        assertTrue(AcademicPolicy.allowsNavigation("https://cwnu.edu.cn/"))
        assertFalse(AcademicPolicy.allowsNavigation("https://cwnu.edu.cn.evil.test/"))
        assertFalse(AcademicPolicy.allowsNavigation("https://person@www.cwnu.edu.cn/"))
        assertFalse(AcademicPolicy.allowsNavigation("http://www.cwnu.edu.cn/"))
        assertFalse(LoginPolicy.allowsNavigation(AcademicPolicy.VPN_ENTRY))
        assertFalse(LoginPolicy.allowsCapture("https://jwxt.cwnu.edu.cn/student/for-std/course-table"))
    }
}
