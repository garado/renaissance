package dev.garado.renaissance.browse

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

enum class BrowseView(val label: String) {
    FRONTS("Fronts"),
    CAMPAIGNS("Campaigns"),
}

class BrowseSettingsStore(private val dataStore: DataStore<Preferences>) {
    val view: Flow<BrowseView> = read(VIEW, BrowseView.CAMPAIGNS)
    val campaignSort: Flow<CampaignSort> = read(CAMPAIGN_SORT, CampaignSort.FRONT)
    val frontSort: Flow<FrontSort> = read(FRONT_SORT, FrontSort.BOARD)
    val dormant: Flow<DormantShown> = read(DORMANT, DormantShown.SHOW)

    suspend fun setView(value: BrowseView) = write(VIEW, value)
    suspend fun setCampaignSort(value: CampaignSort) = write(CAMPAIGN_SORT, value)
    suspend fun setFrontSort(value: FrontSort) = write(FRONT_SORT, value)
    suspend fun setDormant(value: DormantShown) = write(DORMANT, value)

    private inline fun <reified E : Enum<E>> read(key: Preferences.Key<String>, default: E): Flow<E> =
        dataStore.data.map { prefs -> enumValues<E>().firstOrNull { it.name == prefs[key] } ?: default }

    private suspend fun write(key: Preferences.Key<String>, value: Enum<*>) {
        dataStore.edit { it[key] = value.name }
    }

    private companion object {
        // old key, so the saved choice survives the rename
        val VIEW = stringPreferencesKey("home_view")
        val CAMPAIGN_SORT = stringPreferencesKey("browse_campaign_sort")
        val FRONT_SORT = stringPreferencesKey("browse_front_sort")
        val DORMANT = stringPreferencesKey("browse_dormant")
    }
}
