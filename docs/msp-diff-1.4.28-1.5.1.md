# MSP diff: 1.4.28-R10562.1 → 1.5.1-R11278.1

Methods 139 → 145, notifications 76 → 78, server requests 7 → 7, types 777 → 812.

| | breaking | additive |
|---|---|---|
| method | 0 | 6 |
| notification | 0 | 2 |
| serverRequest | 0 | 0 |
| type | 3 | 41 |
| field | 6 | 45 |
| **total** | **9** | **94** |

## Breaking (9)

| area | name | change | detail |
|---|---|---|---|
| field | `ApprovalRequestParams.node` | removed |  |
| field | `Item.node` | removed |  |
| field | `SessionReasoningEffortChangedParams.reasoningEffort` | changed | + null |
| field | `SessionStartParams.defaultNode` | removed |  |
| field | `SessionStartParams.nodes` | removed |  |
| field | `SessionStartResult.nodeRoster` | removed |  |
| type | `SessionStartNode` | removed |  |
| type | `SessionStartNodeRoster` | removed |  |
| type | `SessionStartRosterNode` | removed |  |

## Additive (94)

| area | name | change | detail |
|---|---|---|---|
| method | `session/setModelFallback` | added |  |
| method | `session/setDeveloperPrompt` | added |  |
| method | `skill/reload` | added |  |
| method | `bundledSkills/list` | added |  |
| method | `bundledSkills/readFile` | added |  |
| method | `plugin/marketplaceList` | added |  |
| notification | `session/modelFallbackChanged` | added |  |
| notification | `feedback/solicited` | added |  |
| type | `BundledSkillEntry` | added |  |
| type | `BundledSkillFile` | added |  |
| type | `BundledSkillsListParams` | added |  |
| type | `BundledSkillsListResult` | added |  |
| type | `BundledSkillsReadFileParams` | added |  |
| type | `BundledSkillsReadFileResult` | added |  |
| type | `CapabilityName` | changed | + "feedbackSolicitation" \| "bundledSkills" |
| type | `CompactStatus` | changed | + "steered" |
| type | `CrashCancelledCall` | added |  |
| type | `CrashCancelledCallKind` | added |  |
| field | `EffectiveModel.fallback` | added | optional: ModelFallbackCause |
| field | `ErrorData.forkValidationError` | added | optional: string |
| field | `ErrorData.nextStep` | added | optional: string |
| type | `FeedbackSolicitationOccasion` | added |  |
| type | `FeedbackSolicitedParams` | added |  |
| field | `HookDeclaration.statusMessage` | added | optional: string |
| field | `HookRequestResult.systemMessage` | added | optional: string |
| field | `Item.summarizerUsage` | added | optional: TokenUsage |
| field | `Item.watchStarted` | added | optional: boolean |
| field | `LastTurn.finishReason` | added | optional: string |
| field | `LastTurn.refusal` | added | optional: TokenUsageRefusal |
| type | `ModelFallbackCause` | added |  |
| type | `ModelFallbackPolicy` | added |  |
| type | `ModelFallbackTarget` | added |  |
| type | `ModelFallbackTrigger` | added |  |
| type | `PluginAvailableEntry` | added |  |
| field | `PluginCatalogEntry.detail` | added | optional: PluginDetail |
| type | `PluginContributedHook` | added |  |
| type | `PluginContributes` | added |  |
| type | `PluginDetail` | added |  |
| type | `PluginDiagnosticEntry` | added |  |
| type | `PluginDiagnosticSeverity` | added |  |
| field | `PluginInstallResult.fetchedMarketplace` | added | optional: string |
| field | `PluginInstallResult.keptInUseNotice` | added | optional: string |
| field | `PluginListParams.detail` | added | optional: boolean |
| field | `PluginListResult.managedRosterInForce` | added | optional: boolean |
| type | `PluginManifestFamily` | added |  |
| type | `PluginMarketplaceEntry` | added |  |
| type | `PluginMarketplaceListParams` | added |  |
| type | `PluginMarketplaceListResult` | added |  |
| type | `PluginMarketplaceReadArea` | added |  |
| type | `PluginMarketplaceReadWarning` | added |  |
| type | `PluginTrust` | added |  |
| type | `ReplyExpectation` | added |  |
| field | `RewindParams.missingInputAssets` | added | optional: MissingInputAssets |
| type | `SessionClosedReason` | changed | + "journalError" |
| field | `SessionConfig.hostedPluginDeveloperPrompts` | added | optional: boolean |
| field | `SessionConfig.modelFallback` | added | optional: ModelFallbackPolicy |
| type | `SessionDeveloperPromptMode` | added |  |
| field | `SessionEndpointProviders.google` | added | optional: SessionEndpointProviderOverride |
| field | `SessionEndpointProviders.openai` | added | optional: SessionEndpointProviderOverride |
| field | `SessionForkParams.missingInputAssets` | added | optional: MissingInputAssets |
| field | `SessionForkResult.unavailableInputAssets` | added | optional: UnavailableInputAsset[] |
| field | `SessionListParams.sort` | added | optional: SessionListSort |
| field | `SessionListResult.appliedSort` | added | optional: SessionListSort |
| field | `SessionListResult.otherWorkspacesHaveSessions` | added | optional: boolean |
| type | `SessionListSort` | added |  |
| field | `SessionLoadWarning.mode` | added | optional: ApprovalMode |
| field | `SessionLoadWarning.profileId` | added | optional: string \| null |
| field | `SessionLoadWarning.requestedMode` | added | optional: ApprovalMode |
| field | `SessionModelChangedParams.fallback` | added | optional: ModelFallbackCause |
| type | `SessionModelFallbackChangedParams` | added |  |
| field | `SessionResumeParams.cwd` | added | optional: string |
| field | `SessionResumeResult.crashCancelledCalls` | added | optional: CrashCancelledCall[] |
| type | `SessionSetDeveloperPromptParams` | added |  |
| type | `SessionSetDeveloperPromptResult` | added |  |
| type | `SessionSetModelFallbackParams` | added |  |
| field | `SessionSetReasoningEffortParams.reasoningEffort` | changed | + null |
| field | `SessionStartParams.cwd` | added | optional: string |
| field | `SessionTokenUsageParams.reportedModelId` | added | optional: string |
| field | `SessionWorktree.cwd` | added | optional: string |
| field | `SkillImportCounts.alreadyImported` | added | optional: number |
| field | `SkillImportCounts.invalid` | added | optional: number |
| field | `SkillImportQuarantine.path` | added | optional: string |
| field | `SkillProviderCapability.loaderTool` | added | optional: string |
| type | `SkillReloadParams` | added |  |
| type | `SkillReloadResult` | added |  |
| field | `SnapshotState.modelFallback` | added | optional: ModelFallbackPolicy |
| type | `TurnClientOrigin` | added |  |
| field | `TurnCompletedParams.finishReason` | added | optional: string |
| field | `TurnCompletedParams.refusal` | added | optional: TokenUsageRefusal |
| type | `TurnInputOrigin` | added |  |
| field | `TurnInputPart.origin` | added | optional: TurnInputOrigin |
| field | `TurnStartParams.clientOrigin` | added | optional: TurnClientOrigin |
| field | `TurnStartParams.reply` | added | optional: ReplyExpectation |
| field | `TurnSteerParams.reply` | added | optional: ReplyExpectation |
