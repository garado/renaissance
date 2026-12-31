package dev.garado.renaissance.home

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

enum class HomeView(val label: String) {
    CAMPAIGNS("Campaigns"),
    FRONTS("Fronts"),
}

// home tab options, in the tool's private datastore
class HomeSettingsStore(private val dataStore: DataStore<Preferences>) {
    val view: Flow<HomeView> = dataStore.data.map { prefs ->
        HomeView.entries.firstOrNull { it.name == prefs[VIEW] } ?: HomeView.CAMPAIGNS
    }

    suspend fun setView(view: HomeView) {
        dataStore.edit { it[VIEW] = view.name }
    }

    private companion object {
        val VIEW = stringPreferencesKey("home_view")
    }
}
