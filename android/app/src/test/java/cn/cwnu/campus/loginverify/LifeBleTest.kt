package cn.cwnu.campus.loginverify

import android.Manifest
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
class LifeBleTest {
    private val context get() = ApplicationProvider.getApplicationContext<Context>()
    @Config(sdk = [35])
    @Test fun modernPermissionsDoNotRequestLocationAndNoConnectionWithoutGrant() {
        val controller = LifeBleController(context)
        assertArrayEquals(arrayOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT), controller.requiredPermissions())
        controller.connect(LifePolicy.parseCode("KLCXKJ-Water,B,C47F00000001")!!)
        assertEquals(BlePhase.PERMISSION_NEEDED, controller.state.value.phase)
        assertFalse(controller.state.value.active)
        assertTrue(controller.state.value.services.isEmpty())
        controller.discoverServices()
        assertEquals(BlePhase.PERMISSION_NEEDED, controller.state.value.phase)
        controller.disconnect()
        assertTrue(controller.state.value.services.isEmpty())
    }
    @Config(sdk = [28])
    @Test fun legacyScanningNeedsFineLocation() {
        assertArrayEquals(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION), LifeBleController(context).requiredPermissions())
    }
}
