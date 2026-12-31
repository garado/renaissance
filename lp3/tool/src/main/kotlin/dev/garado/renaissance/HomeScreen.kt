package dev.garado.renaissance

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import dev.garado.renaissance.schedule.ScheduleScreen
import androidx.compose.ui.Modifier
import androidx.lifecycle.viewModelScope
import com.thelightphone.sdk.InitialScreen
import com.thelightphone.sdk.LightScreen
import com.thelightphone.sdk.LightViewModel
import com.thelightphone.sdk.SealedLightActivity
import com.thelightphone.sdk.ui.LightBarButton
import com.thelightphone.sdk.ui.LightBottomBar
import com.thelightphone.sdk.ui.LightIcons
import com.thelightphone.sdk.ui.LightTheme
import com.thelightphone.sdk.ui.LightThemeController
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.LightTopBar
import com.thelightphone.sdk.ui.LightTopBarCenter
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.api.Api
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.api.Front
import dev.garado.renaissance.browse.FrontCampaignsScreen
import dev.garado.renaissance.campaign.CampaignDetailsScreen
import dev.garado.renaissance.settings.SettingsScreen
import dev.garado.renaissance.today.TodayScreen
import dev.garado.renaissance.api.CalendarEvent
import dev.garado.renaissance.event.EventDetailsScreen
import dev.garado.renaissance.habits.HabitsScreen
import dev.garado.renaissance.campaign.CampaignTaskDetailsScreen
import androidx.compose.runtime.mutableStateOf
import dev.garado.renaissance.api.ConnectionStatus
import dev.garado.renaissance.api.ServerConfig
import dev.garado.renaissance.api.ServerStore
import dev.garado.renaissance.data.AppData
import dev.garado.renaissance.data.AppCache
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import java.io.File
import dev.garado.renaissance.browse.BrowseSettingsScreen
import dev.garado.renaissance.browse.BrowseSettingsStore
import dev.garado.renaissance.tabs.Tab
import dev.garado.renaissance.tabs.TabIcon
import dev.garado.renaissance.ui.TintPainter
import dev.garado.renaissance.worklog.WorkLogsScreen
import androidx.compose.ui.res.painterResource
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class HomeScreenViewModel(private val store: ServerStore, cache: AppCache? = null) : LightViewModel<Unit>() {
    private val api = Api()

    private val _tab = MutableStateFlow(Tab.HOME)
    val tab: StateFlow<Tab> = _tab.asStateFlow()

    val server: StateFlow<ServerConfig?> = store.config.stateIn(viewModelScope, SharingStarted.Eagerly, null)

    private val _status = MutableStateFlow(ConnectionStatus.UNPAIRED)
    val status: StateFlow<ConnectionStatus> = _status.asStateFlow()

    private val _pairError = MutableStateFlow<String?>(null)
    val pairError: StateFlow<String?> = _pairError.asStateFlow()

    val data = AppData(api, viewModelScope, cache)

    // only the latest check may write the status
    private var checkJob: Job? = null

    init {
        viewModelScope.launch {
            server.collect { check(it) }
        }
    }

    fun select(tab: Tab) {
        _tab.value = tab
    }

    fun paired(result: Result<ServerConfig>) {
        result.fold(
            onSuccess = {
                _pairError.value = null
                viewModelScope.launch { store.save(it) }
            },
            onFailure = { _pairError.value = it.message ?: "Bad code" },
        )
    }

    fun unpair() {
        data.clear(forget = true)
        viewModelScope.launch { store.clear() }
    }

    fun recheck() = check(server.value)

    // shows the saved copy at once, then checks and loads; what's shown stays if that fails (offline)
    private fun check(config: ServerConfig?) {
        checkJob?.cancel()
        if (config == null) {
            // also the moment before the saved pairing is read, so the saved copy stays
            data.clear()
            _status.value = ConnectionStatus.UNPAIRED
            return
        }
        if (data.serverUrl != null && data.serverUrl != config.url) data.clear()
        _status.value = ConnectionStatus.CHECKING
        checkJob = viewModelScope.launch {
            data.showCached(config)
            val result = api.check(config)
            ensureActive()
            _status.value = result
            if (result == ConnectionStatus.CONNECTED) data.load(config)
        }
    }

    // look for changes every minute; retry the connection if it's down.
    // runs while the app lives; android freezes it in the background.
    init {
        viewModelScope.launch {
            while (true) {
                delay(POLL_MS)
                when (_status.value) {
                    ConnectionStatus.CONNECTED -> try {
                        data.poll()
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Exception) {
                        // a check that's running decides the status
                        if (checkJob?.isActive != true) _status.value = ConnectionStatus.UNREACHABLE
                    }
                    ConnectionStatus.UNREACHABLE -> recheck()
                    else -> {}
                }
            }
        }
    }

    override fun onCleared() {
        super.onCleared()
        api.close()
    }

    private companion object {
        const val POLL_MS = 60_000L
    }
}

@InitialScreen
class HomeScreen(sealedActivity: SealedLightActivity) : LightScreen<Unit, HomeScreenViewModel>(sealedActivity) {

    override val viewModelClass: Class<HomeScreenViewModel>
        get() = HomeScreenViewModel::class.java

    override fun createViewModel() = HomeScreenViewModel(ServerStore(lightContext.dataStore), AppCache(File(lightContext.filesDir, "cache.json")))

    val browseSettings by lazy { BrowseSettingsStore(lightContext.dataStore) }

    // on the shell, not in remember: the text editor takes this screen out of composition
    val searchQuery = mutableStateOf("")

    private var previousTab = Tab.HOME

    // a bottom bar tap
    private fun open(tab: Tab) {
        val opens = tab.opens
        if (opens != null) {
            opens(this)
            return
        }
        if (viewModel.tab.value != tab) previousTab = viewModel.tab.value
        viewModel.select(tab)
        tab.onSelect?.invoke(this)
    }

    // back to the tab before search
    fun leaveSearch() {
        viewModel.select(if (previousTab == Tab.SEARCH) Tab.HOME else previousTab)
    }

    fun openSettings() {
        navigateTo(screenFactory = { SettingsScreen(it, viewModel) })
    }

    fun openBrowseSettings() {
        navigateTo(screenFactory = { BrowseSettingsScreen(it, browseSettings) })
    }

    fun openFront(front: Front) = openFrontById(front.id)

    fun openFrontById(frontId: String) {
        navigateTo(screenFactory = { FrontCampaignsScreen(it, frontId, viewModel.data, browseSettings) })
    }

    fun openCampaign(campaign: Campaign) = openCampaignById(campaign.id)

    fun openCampaignById(campaignId: String) {
        navigateTo(screenFactory = { CampaignDetailsScreen(it, campaignId, viewModel.data) })
    }

    fun openTask(taskId: String) {
        navigateTo(screenFactory = { CampaignTaskDetailsScreen(it, taskId, viewModel.data) })
    }

    fun openToday() {
        navigateTo(screenFactory = { TodayScreen(it, viewModel.data) })
    }

    fun openHabits() {
        navigateTo(screenFactory = { HabitsScreen(it, viewModel.data) })
    }

    fun openEvent(event: CalendarEvent) {
        navigateTo(screenFactory = { EventDetailsScreen(it, event, viewModel.data) })
    }

    fun openSchedule() {
        navigateTo(screenFactory = { ScheduleScreen(it, viewModel.data) })
    }

    fun openWorkLogs() {
        navigateTo(screenFactory = { WorkLogsScreen(it, viewModel.data) })
    }

    @Composable
    override fun Content() {
        val tab by viewModel.tab.collectAsState()
        val browseView by browseSettings.view.collectAsState(initial = null)
        val themeColors by LightThemeController.colors.collectAsState()
        val title = if (tab == Tab.BROWSE) browseView?.label ?: tab.label else tab.label

        LightTheme(colors = themeColors) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .background(LightThemeTokens.colors.background),
            ) {
                val topBar = tab.topBar
                if (topBar != null) {
                    topBar(this@HomeScreen)
                } else {
                    LightTopBar(
                        center = LightTopBarCenter.Text(title),
                        rightButton = tab.menu?.let { menu ->
                            LightBarButton.LightIcon(icon = tab.menuIcon, contentDescription = "Options", sizeUnits = 1.25f, onClick = { menu(this@HomeScreen) })
                        },
                    )
                }

                Column(
                    modifier = Modifier
                        .weight(1f)
                        .padding(horizontal = 1f.gridUnitsAsDp()),
                ) {
                    tab.content(this@HomeScreen)
                }

                val iconColor = LightThemeTokens.colors.content
                LightBottomBar(
                    items = Tab.entries.map { t ->
                        when (val icon = t.icon) {
                            is TabIcon.Sdk -> LightBarButton.LightIcon(
                                icon = icon.icon,
                                contentDescription = t.label,
                                sizeUnits = icon.size,
                                onClick = { open(t) },
                            )
                            is TabIcon.Drawable -> LightBarButton.Icon(
                                painter = TintPainter(painterResource(icon.id), iconColor),
                                contentDescription = t.label,
                                sizeUnits = icon.size,
                                onClick = { open(t) },
                            )
                        }
                    },
                )
            }
        }
    }
}
