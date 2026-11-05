package cn.cwnu.campus.loginverify

import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.math.BigDecimal

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [28])
class XiaodingApiTest {
    private fun identity(owner: String = "merchant-a") = XiaodingIdentity("a".repeat(32),
        JSONObject().put("guid", "user-a").put("uid", 123),
        JSONObject().put("guid", "wallet-a").put("money", "12.340").put("consumeEnterpriseGuid", owner),
        JSONObject().put("guid", "project-a").put("enterpriseGuid", "merchant-a").put("codeNo", 27))
    private fun client(reply: (Request) -> String) = OkHttpClient.Builder().addInterceptor { chain ->
        Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("OK")
            .body(reply(chain.request()).toResponseBody()).build()
    }.build()
    @Test fun loginRequiresSuccessfulHumanChallengeAndFalseResultDoesNotAuthorize() = runBlocking {
        val seen = mutableListOf<String>()
        val api = XiaodingApi(http = client { req ->
            seen += req.url.encodedPath
            if (req.url.encodedPath.endsWith("/get")) """{"code":1,"data":{"token":"challenge","secretKey":"1234567890123456"}}"""
            else """{"code":1,"data":{"result":false}}"""
        })
        try { api.login("13800000000", "test-only", false); fail() } catch (_: IllegalArgumentException) { }
        assertTrue(seen.isEmpty())
        val challenge = api.captcha()
        try { api.checkCaptcha(challenge, 10.0); fail() } catch (_: XiaodingApiException) { }
        try { api.login("13800000000", "test-only", false); fail() } catch (_: IllegalArgumentException) { }
        assertEquals(2, seen.size)
        assertFalse(seen.any { it.endsWith("/login") })
    }
    @Test fun walletMoneyRemainsExactAndIsRestrictedToSelectedMerchant() {
        val api = XiaodingApi()
        assertEquals(0, api.availableMoney(identity()).compareTo(BigDecimal("12.340")))
        assertEquals(BigDecimal.ZERO, api.availableMoney(identity("merchant-b")))
        assertEquals(BigDecimal.ZERO, api.availableMoney(identity().apply { project = null }))
        val device = JSONObject().put("rateOne", 1).put("mortgageCoefficient", 3.5)
        assertEquals(BigDecimal("0.21"), api.maximumDeposit(identity(), device))
        assertEquals(BigDecimal("0.10"), api.maximumDeposit(identity().apply { wallet.put("money", 0.105) }, device))
    }
    @Test fun numericWalletResponsesAreReadWithoutChangingMoneyUnits() = runBlocking {
        val api = XiaodingApi(http = client { req ->
            assertEquals("/gateway/payment/service/wallet/outside/user-a", req.url.encodedPath)
            """{"code":1,"data":{"guid":"wallet-a","userGuid":"user-a","money":1.234,"consumeEnterpriseGuid":"merchant-a"}}"""
        })
        val id = identity()
        api.wallet(id)
        assertEquals(0, api.availableMoney(id).compareTo(BigDecimal("1.234")))
    }
    @Test fun settlementUsesPatchFormWalletGuidAndDeviceThousandths() = runBlocking {
        var received: Request? = null
        val api = XiaodingApi(http = client { req -> received = req; """{"code":1,"data":{"guid":"consume-a","money":0.123,"orderGuid":"order-a"}}""" })
        val status = XiaodingProtocol.DeviceStatus(27, 32, 123, ByteArray(6), "20", 3, byteArrayOf(1,2,3,4), ByteArray(49))
        val record = XiaodingProtocol.Consumption(byteArrayOf(0x26,1,1,0,0,0),27,32,123,2,1,123, byteArrayOf(0x80.toByte(),1,2))
        val result = api.settleWater(identity(), "consume-a", true, status, record)
        assertEquals("order-a", result.getString("orderGuid"))
        val req = received!!
        assertEquals("PATCH", req.method)
        assertEquals("/gateway/drinking/service/consume/consume-close", req.url.encodedPath)
        assertEquals("wallet-a", req.header("Tenant-User-Wallet-Guid"))
        val body = Buffer().apply { req.body!!.writeTo(this) }.readUtf8()
        assertTrue(body.contains("userGuid=wallet-a")); assertTrue(body.contains("amount=0.123")); assertTrue(body.contains("metadata=800102"))
        assertFalse(body.contains("userGuid=user-a"))
    }
    @Test fun crossUserAndZeroAmountNeverSubmitSettlement() = runBlocking {
        var requests = 0
        val api = XiaodingApi(http = client { requests++; "{}" })
        val status = XiaodingProtocol.DeviceStatus(27,32,123, ByteArray(6),"20",3,ByteArray(4),ByteArray(49))
        val other = XiaodingProtocol.Consumption(ByteArray(6),27,32,999,2,1,100,ByteArray(42))
        try { api.settleWater(identity(),"consume-a",true,status,other); fail() } catch (_: IllegalArgumentException) { }
        try { api.settleWater(identity(),"consume-a",true,status,other.copy(userUid=123,milliYuan=0)); fail() } catch (_: IllegalArgumentException) { }
        assertEquals(0, requests)
    }
}
