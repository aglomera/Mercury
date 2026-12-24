package com.mercury.remote

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Computer
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Terminal
import androidx.compose.material.icons.filled.TouchApp
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.viewmodel.compose.viewModel
import com.mercury.remote.ui.components.StatusHeader
import com.mercury.remote.ui.screens.AgentScreen
import com.mercury.remote.ui.screens.DevicesScreen
import com.mercury.remote.ui.screens.LlmSettingsScreen
import com.mercury.remote.ui.screens.RemoteControlScreen
import com.mercury.remote.ui.screens.TerminalScreen
import com.mercury.remote.ui.state.MercuryViewModel
import com.mercury.remote.ui.theme.MercuryTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MercuryTheme {
                MercuryApp()
            }
        }
    }
}

@Composable
private fun MercuryApp(viewModel: MercuryViewModel = viewModel()) {
    val state by viewModel.uiState.collectAsState()
    var selectedTab by remember { mutableIntStateOf(0) }
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(state.snackMessage) {
        val msg = state.snackMessage ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(msg)
        viewModel.clearSnack()
    }

    val tabs = listOf(
        "PCs" to Icons.Default.Computer,
        "Tela" to Icons.Default.TouchApp,
        "Terminal" to Icons.Default.Terminal,
        "IA" to Icons.Default.AutoAwesome,
        "LLMs" to Icons.Default.Settings,
    )

    val agentRunning = state.activeTask?.status == "running" || state.activeTask?.status == "waiting_permission"

    Scaffold(
        topBar = {
            StatusHeader(
                deviceName = state.selectedDevice?.deviceName ?: "Sem PC",
                connectionState = state.connectionState,
                activeModelLabel = state.activeTask?.activeProviderName,
                agentRunning = agentRunning,
                onEmergencyStop = viewModel::stopAgent,
            )
        },
        snackbarHost = { SnackbarHost(snackbarHostState) },
        bottomBar = {
            NavigationBar {
                tabs.forEachIndexed { idx, (label, icon) ->
                    NavigationBarItem(
                        selected = selectedTab == idx,
                        onClick = { selectedTab = idx },
                        icon = { Icon(icon, contentDescription = label) },
                        label = { Text(label) },
                    )
                }
            }
        },
    ) { padding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            when (selectedTab) {
                0 -> DevicesScreen(
                    devices = state.devices,
                    selectedDevice = state.selectedDevice,
                    connectionState = state.connectionState,
                    connectionError = state.connectionError,
                    onConnect = {
                        viewModel.connect(it)
                        selectedTab = 1
                    },
                    onDisconnect = viewModel::disconnect,
                    onWake = viewModel::wakeDevice,
                    onSave = viewModel::saveDevice,
                    onImportJson = viewModel::importPairingJson,
                    onDelete = viewModel::deleteDevice,
                )

                1 -> RemoteControlScreen(
                    bitmap = state.screenBitmap,
                    streaming = state.streamingScreen,
                    windows = state.windows,
                    onCapture = viewModel::captureScreenOnce,
                    onToggleStream = viewModel::toggleScreenStream,
                    onClickNormalized = viewModel::clickNormalized,
                    onScroll = viewModel::scroll,
                    onTypeText = viewModel::typeText,
                    onPressHotkey = viewModel::pressHotkey,
                    onRefreshWindows = viewModel::refreshWindows,
                    onFocusWindow = viewModel::focusWindow,
                    onCloseWindow = viewModel::closeWindow,
                    onLaunchApp = viewModel::launchApp,
                )

                2 -> TerminalScreen(
                    output = state.terminalOutput,
                    running = state.terminalRunning,
                    onExec = viewModel::execTerminal,
                    onClear = viewModel::clearTerminal,
                )

                3 -> AgentScreen(
                    activeTask = state.activeTask,
                    pendingPermissions = state.pendingPermissions,
                    lastFailover = state.lastFailover,
                    onStartTask = viewModel::startAgentTask,
                    onStopTask = viewModel::stopAgent,
                    onSetTaskMode = viewModel::setTaskMode,
                    onRespondPermission = viewModel::respondPermission,
                )

                4 -> LlmSettingsScreen(
                    providers = state.providers,
                    onUpsert = viewModel::upsertProvider,
                    onDelete = viewModel::deleteProvider,
                    onMove = viewModel::moveProvider,
                    onTest = viewModel::testProvider,
                )
            }
        }
    }
}
