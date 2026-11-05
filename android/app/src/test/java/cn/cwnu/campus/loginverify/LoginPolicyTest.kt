package cn.cwnu.campus.loginverify

import org.junit.Assert.*
import org.junit.Test

class LoginPolicyTest {
    @Test fun captureOnlyOnOfficialHttpsSuccessPage() {
        assertTrue(LoginPolicy.allowsCapture("https://mobile.cwnu.edu.cn/plat/shouyeUser"))
        assertTrue(LoginPolicy.allowsCapture("https://mobile.cwnu.edu.cn:443/plat/shouyeUser/"))
        for (url in listOf(
            "https://mobile.cwnu.edu.cn/plat/login", "https://mobile.cwnu.edu.cn/plat/login/",
            "https://mobile.cwnu.edu.cn/plat/?name=loginTransit", "https://mobile.cwnu.edu.cn/plat/loginTransit",
            "https://mobile.cwnu.edu.cn/plat/shouyeUser/details",
            "http://mobile.cwnu.edu.cn/plat/shouyeUser", "https://mobile.cwnu.edu.cn.evil.test/plat/shouyeUser",
            "https://mobile.cwnu.edu.cn@evil.test/plat/shouyeUser", "https://evil.test@mobile.cwnu.edu.cn/plat/shouyeUser",
            "https://mobile.cwnu.edu.cn:8443/plat/shouyeUser", "https://authserver.cwnu.edu.cn/plat/shouyeUser",
            "https://mobile.cwnu.edu.cn/berserker-auth/", "file:///plat/", "https://mobile.cwnu.edu.cn/plat-other/",
            "https://mobile.cwnu.edu.cn/plat/../other/",
        )) assertFalse(url, LoginPolicy.allowsCapture(url))
        assertTrue(LoginPolicy.allowsNavigation("https://authserver.cwnu.edu.cn/authserver/login"))
        assertFalse(LoginPolicy.allowsNavigation("javascript:alert(1)"))
    }

    @Test fun rejectsHeaderControlsAndUnboundedTokens() {
        assertTrue(LoginPolicy.acceptsToken("synthetic-test-session"))
        assertFalse(LoginPolicy.acceptsToken(""))
        assertFalse(LoginPolicy.acceptsToken("test\r\nInjected:yes"))
        assertFalse(LoginPolicy.acceptsToken("test session"))
        assertFalse(LoginPolicy.acceptsToken("x".repeat(16_385)))
    }

    @Test fun configuredWalletUsesFenAndRejectsMissingRequiredAmounts() {
        assertEquals(400L, BalanceRules.calculate("0", 120, -20, 300))
        assertEquals(300L, BalanceRules.calculate("1", null, null, 300))
        assertEquals(100L, BalanceRules.calculate("2", 120, -20, null))
        assertNull(BalanceRules.calculate("0", null, -20, 300))
        assertNull(BalanceRules.calculate("2", 120, null, 300))
        assertNull(BalanceRules.calculate("unknown", 120, -20, 300))
        assertNull(BalanceRules.calculate("0", Long.MAX_VALUE, 1, 0))
    }

    @Test fun fractionalOrMissingMoneyNeverBecomesZero() {
        assertEquals(120L, BalanceRules.fen("120"))
        assertEquals(0L, BalanceRules.fen("0"))
        assertNull(BalanceRules.fen(null))
        assertNull(BalanceRules.fen(""))
        assertNull(BalanceRules.fen("1.2"))
        assertNull(BalanceRules.fen("NaN"))
    }
}
