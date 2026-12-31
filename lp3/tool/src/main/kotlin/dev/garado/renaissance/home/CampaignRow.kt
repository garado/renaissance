package dev.garado.renaissance.home

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.thelightphone.sdk.ui.LightText
import com.thelightphone.sdk.ui.LightTextVariant
import com.thelightphone.sdk.ui.LightThemeTokens
import com.thelightphone.sdk.ui.gridUnitsAsDp
import dev.garado.renaissance.R
import dev.garado.renaissance.api.Campaign
import dev.garado.renaissance.ui.InlineIcon

// name (+ blocked / dormant marks), then a smaller line: progress · dates
@Composable
fun CampaignRow(campaign: Campaign, meta: CampaignMeta) {
    val copy = LightThemeTokens.typography.copy
    val detail = LightThemeTokens.typography.detail
    val gap = 0.25f.gridUnitsAsDp()

    Column(modifier = Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            LightText(
                text = campaign.name,
                variant = LightTextVariant.Copy,
                lighten = campaign.dormant,
                modifier = Modifier.weight(1f, fill = false),
            )
            if (campaign.blocked) {
                InlineIcon(R.drawable.ic_blocked, copy, Modifier.padding(start = gap), contentDescription = "Blocked")
            }
            if (campaign.dormant) {
                InlineIcon(R.drawable.ic_dormant, copy, Modifier.padding(start = gap), lighten = true, contentDescription = "Dormant")
            }
        }
        if (!meta.isEmpty) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = gap)) {
                if (meta.progress != null) {
                    InlineIcon(R.drawable.ic_progress, detail, Modifier.padding(end = gap), scale = 0.9f, lighten = true)
                }
                LightText(
                    text = listOfNotNull(meta.progress, *meta.parts.toTypedArray()).joinToString(" · "),
                    variant = LightTextVariant.Detail,
                    lighten = true,
                )
            }
        }
    }
}
