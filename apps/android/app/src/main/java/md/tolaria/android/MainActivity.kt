package md.tolaria.android

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import md.tolaria.android.state.TolariaViewModel
import md.tolaria.android.ui.TolariaAppRoot

class MainActivity : ComponentActivity() {
    private val viewModel: TolariaViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        handleDeepLinkIntent(intent)
        setContent {
            TolariaAppRoot(viewModel = viewModel)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLinkIntent(intent)
    }

    override fun onStop() {
        super.onStop()
        viewModel.onAppBackgrounded(applicationContext)
    }

    private fun handleDeepLinkIntent(intent: Intent?) {
        val data = intent?.dataString ?: return
        if (data.startsWith("tolaria://", ignoreCase = true)) {
            viewModel.handleIncomingDeepLink(data)
        }
    }
}
