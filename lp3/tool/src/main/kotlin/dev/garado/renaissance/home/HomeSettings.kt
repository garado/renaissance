package dev.garado.renaissance.home

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

// in the order the view choice shows them
enum class HomeView(val label: String) {
    FRONTS("Fronts"),
    CAMPAIGNS("Campaigns"),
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
