package cn.cwnu.campus.loginverify

import java.net.URLEncoder
import org.junit.Assert.*
import org.junit.Test

class LifePolicyTest {
    @Test fun identifiesFullMacAndOfficialMachineCode() {
        for (id in listOf("C47F00000001", "C47F00000002")) {
            val device = LifePolicy.parseCode("  KLCXKJ-Water,B,${id.lowercase()}\n")!!
            assertEquals(LifeProvider.XIAODING, device.provider)
            assertEquals(id, device.id)
            assertEquals(id.chunked(2).joinToString(":"), device.mac)
        }
        val haile = LifePolicy.parseCode("https://bcw.haier.net/barCode/GTB2601010001")!!
        assertEquals(LifeProvider.HAILE, haile.provider)
        assertEquals("GTB2601010001", haile.id)
        assertEquals(haile, LifePolicy.parseCode("https://bcw.haier.net:443/barCode/GTB2601010001"))
    }
    @Test fun rejectsMalformedAddressesAndUntrustedMachines() {
        for (code in listOf(
            "KLCXKJ-Water,B,C47F0000000", "KLCXKJ-Water,C,C47F00000001", "KLCXKJ-Water,B,000000000000", "KLCXKJ-Water,B,FFFFFFFFFFFF",
            "KLCXKJ-Water,B,C4:7F:00:00:00:01", "KLCXKJ-Water,B,7F00000001", "KLCXKJ-Water,B,C47F00000001,command",
            "http://bcw.haier.net/barCode/GTB2601010001", "https://bcw.haier.net.evil.test/barCode/GTB2601010001",
            "https://evil@bcw.haier.net/barCode/GTB2601010001", "https://bcw.haier.net:8443/barCode/GTB2601010001",
            "https://bcw.haier.net/barCode/GTB2601010001?token=x", "https://bcw.haier.net/barCode/GTB2601010001#x",
            "https://bcw.haier.net/anything/../barCode/GTB2601010001", "https://bcw.haier.net/barCode/GTB%32%33",
            "javascript:alert(1)", "file:///barCode/GTB2601010001", "x".repeat(2049)
        )) assertNull(code, LifePolicy.parseCode(code))
    }
    @Test fun linksValidatePayloadProviderAndExactQuery() {
        val water = "KLCXKJ-Water,B,C47F00000001"
        val washer = "https://bcw.haier.net/barCode/GTB2601010001"
        fun encoded(code: String) = URLEncoder.encode(code, "UTF-8")
        assertEquals(LifePolicy.parseCode(water), LifePolicy.parseLink("cwnu://life/device?code=${encoded(water)}")!!.device)
        assertEquals(LifePolicy.parseCode(washer), LifePolicy.parseLink("cwnu://life/haile?code=${encoded(washer)}")!!.device)
        assertEquals(LifeLink(LifeProvider.XIAODING, null), LifePolicy.parseLink("cwnu://life/device"))
        assertEquals(LifeLink(LifeProvider.HAILE, null), LifePolicy.parseLink("cwnu://life/haile"))
        for (link in listOf(
            "cwnu://life/device?code=", "cwnu://life/device?code=%invalid", "cwnu://life/device?x=y", "cwnu://life/device?",
            "cwnu://life/device?code=${encoded(water)}&code=${encoded(water)}", "cwnu://life/device?code=${encoded(water)}&x=y",
            "cwnu://life/device?code=${encoded(washer)}", "cwnu://life/haile?code=${encoded(water)}", "cwnu://user@life/device",
            "cwnu://life:80/device", "cwnu://life/device#x", "cwnu://life/device/", "cwnu://life/other", "https://life/device"
        )) assertNull(link, LifePolicy.parseLink(link))
    }
    @Test fun haileWebViewBlocksOtherNavigationSchemesAndCredentials() {
        assertTrue(LifePolicy.allowsHaileNavigation(LifePolicy.HAILE_LOGIN))
        assertTrue(LifePolicy.allowsHaileResource("https://yshz-user.haier-ioc.com/login/getCode"))
        assertTrue(LifePolicy.allowsHaileResource("https://static.haier-ioc.com/image.png"))
        assertFalse(LifePolicy.allowsHaileNavigation("https://yshz-user.haier-ioc.com/login/getCode"))
        for (url in listOf("http://h5.haier-ioc.com/", "https://h5.haier-ioc.com.evil.test/", "https://evil@h5.haier-ioc.com/", "https://h5.haier-ioc.com:8443/", "javascript:alert(1)", "file:///x", "weixin://x", "alipays://x", "intent://x")) {
            assertFalse(url, LifePolicy.allowsHaileNavigation(url)); assertFalse(url, LifePolicy.allowsHaileResource(url))
        }
    }
}
