import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { TonieCardProps, TonieInfo } from "../../../types/tonieTypes";
import { TooltipInfo, ValidateStatus } from "../../../types/tonieCardTypes";
import { NotificationTypeEnum } from "../../../types/teddyCloudNotificationTypes";
import { TeddyCloudApi } from "../../../api";
import { defaultAPIConfig } from "../../../config/defaultApiConfig";
import { useTeddyCloud } from "../../../provider/TeddyCloudProvider";
import { EditTonieModal } from "../toniecard/modals/EditTonieModal";
import { SelectAudioFileResult, SelectAudioModal } from "../common/modals/SelectAudioModal";
import { CustomModelEditor } from "../custommodel/CustomModelEditor";
import { toModelKey, useCustomModelKeys } from "../hooks/useCustomModelKeys";
import { useTonieCardActions } from "../toniecard/hooks/useTonieCardActions";
import { useTooltipInfoByModel } from "../toniecard/hooks/useTooltipInfoByModel";
import { getInfoForTooltip } from "../toniecard/utils/tooltipInfo";
import { useTonieCardSaveFlow } from "../toniecard/hooks/useTonieCardSaveFlow";
import { locateModelAudioInLibrary } from "../../../utils/teddycloud/modelAudioResolution";

const api = new TeddyCloudApi(defaultAPIConfig());

export interface TonieEditModalHostProps {
    tonieCard: TonieCardProps;
    overlay: string;
    onClose: () => void;
    onUpdate: (updatedTonieCard: TonieCardProps) => void;
}

export const TonieEditModalHost: React.FC<TonieEditModalHostProps> = ({
    tonieCard,
    overlay,
    onClose,
    onUpdate,
}) => {
    const { t } = useTranslation();
    const { addNotification, addLoadingNotification, closeLoadingNotification } = useTeddyCloud();

    const [isEditModalOpen, setIsEditModalOpen] = useState(true);
    const [isSelectFileModalOpen, setSelectFileModalOpen] = useState(false);
    const [fileSelectTarget, setFileSelectTarget] = useState<"source" | "rotation">("source");
    const [isCreateModelModalOpen, setIsCreateModelModalOpen] = useState(false);
    const [isEditModelModalOpen, setIsEditModelModalOpen] = useState(false);

    const [keyRadioStreamSearch] = useState(0);
    const [keyTonieArticleSearch] = useState(0);
    const [keySelectFileFileBrowser, setKeySelectFileFileBrowser] = useState(0);

    const initialModel = tonieCard.tonieInfo.model || "";
    const initialRotationMode = (
        tonieCard.rotationMode === "sequential" || tonieCard.rotationMode === "random"
            ? tonieCard.rotationMode
            : "off"
    ) as "off" | "sequential" | "random";
    const initialRotationSources = Array.isArray(tonieCard.rotationSources)
        ? tonieCard.rotationSources
        : [];
    const initialRandomChapter = Boolean(tonieCard.randomChapter);
    const [selectedModel, setSelectedModel] = useState<string>(initialModel);
    const [selectedSource, setSelectedSource] = useState<string>(tonieCard.source || "");
    const [tempSelectedSource, setTempSelectedSource] = useState<string>(tonieCard.source || "");
    const [rotationMode, setRotationMode] = useState<"off" | "sequential" | "random">(
        initialRotationMode,
    );
    const [rotationSources, setRotationSources] = useState<string[]>(initialRotationSources);
    const [randomChapter, setRandomChapter] = useState<boolean>(initialRandomChapter);
    const [selectedModelDisplayText, setSelectedModelDisplayText] = useState<string>(() => {
        if (initialModel && tonieCard.tonieInfo.series) {
            const episode = tonieCard.tonieInfo.episode || "";
            return `[${initialModel}] ${tonieCard.tonieInfo.series}${episode ? ` - ${episode}` : ""}`;
        }
        return "";
    });

    const [pickedSource, setPickedSource] = useState<SelectAudioFileResult | null>(null);
    const [locatedModelAudio, setLocatedModelAudio] = useState<{
        model: string;
        path: string;
    } | null>(null);
    const [isLocatingModelAudio, setIsLocatingModelAudio] = useState(false);

    const [inputValidationModel, setInputValidationModel] = useState<{
        validateStatus: ValidateStatus;
        help: string;
    }>({ validateStatus: "", help: "" });

    const [inputValidationSource, setInputValidationSource] = useState<{
        validateStatus: ValidateStatus;
        help: string;
    }>({ validateStatus: "", help: "" });

    const customModelKeys = useCustomModelKeys(isEditModalOpen);
    const isSelectedModelCustom = customModelKeys.has(toModelKey(selectedModel));

    useEffect(() => {
        setInputValidationSource((prev) =>
            prev.validateStatus === "warning" ? { validateStatus: "", help: "" } : prev,
        );
    }, [selectedModel]);

    const handleCloseAll = (open: boolean) => {
        setIsEditModalOpen(open);
        if (!open) {
            onClose();
        }
    };

    const modelTitle =
        `${tonieCard.tonieInfo.series}` +
        (tonieCard.tonieInfo.episode ? ` - ${tonieCard.tonieInfo.episode}` : "");

    const hasRotationChanges =
        rotationMode !== initialRotationMode ||
        JSON.stringify(rotationSources) !== JSON.stringify(initialRotationSources);
    const hasRandomChapterChange = randomChapter !== initialRandomChapter;

    const hasPendingChanges =
        selectedSource !== (tonieCard.source || "") ||
        selectedModel !== (tonieCard.tonieInfo.model || "") ||
        hasRotationChanges ||
        hasRandomChapterChange;

    const fetchUpdatedTonieCard = async () => {
        try {
            const updatedTonieCard = await api.apiGetTagInfo(tonieCard.ruid, overlay);
            onUpdate(updatedTonieCard);
        } catch (error) {
            addNotification(
                NotificationTypeEnum.Error,
                t("tonies.messages.errorFetchingUpdatedCard"),
                t("tonies.messages.errorFetchingUpdatedCardDetails", {
                    model: modelTitle,
                    ruid: tonieCard.ruid,
                }).replace(' "" ', "") + error,
                t("tonies.title"),
            );
        }
    };

    const selectedAudioInfo = ((): Partial<TonieInfo> | undefined => {
        const source = selectedSource.trim();
        if (!source) return undefined;
        if (pickedSource && pickedSource.path === selectedSource) return pickedSource.tonieInfo;
        if (locatedModelAudio && locatedModelAudio.path === selectedSource) {
            return { model: locatedModelAudio.model };
        }
        if (selectedSource === (tonieCard.source || "")) {
            if ("sourceInfo" in tonieCard && tonieCard.sourceInfo) return tonieCard.sourceInfo;
            if (source.startsWith("lib://")) return tonieCard.tonieInfo;
        }
        return undefined;
    })();

    const audioModel = (selectedAudioInfo?.model || "").trim();
    const modelAudioPath =
        locatedModelAudio && toModelKey(locatedModelAudio.model) === toModelKey(selectedModel)
            ? locatedModelAudio.path
            : null;

    const { tooltipInfoByModel } = useTooltipInfoByModel({
        isEditModalOpen,
        selectedModel,
        audioModel,
        overlay,
    });

    const { handleLiveClick, handleNoCloudClick } = useTonieCardActions({
        tonieCard,
        overlay,
        modelTitle,
        t,
        addNotification,
        addLoadingNotification,
        closeLoadingNotification,
        fetchUpdatedTonieCard,
    });

    const { handleSaveChanges: handleBaseSaveChanges } = useTonieCardSaveFlow({
        tonieCard,
        overlay,
        modelTitle,
        selectedModel,
        selectedSource,
        audioModel,
        modelAudioPath,
        fetchUpdatedTonieCard,
        setIsEditModalOpen: handleCloseAll,
        setInputValidationModel,
        setInputValidationSource,
        t,
        addNotification,
        handleNoCloudClick,
        handleLiveClick,
    });

    const handleSaveChanges = async () => {
        if (hasRotationChanges) {
            try {
                await api.apiSetTonieRotation(tonieCard.ruid, rotationMode, rotationSources, overlay);
            } catch (error) {
                addNotification(
                    NotificationTypeEnum.Error,
                    t("tonies.rotation.saveError", {
                        defaultValue: "Rotation konnte nicht gespeichert werden",
                    }),
                    String(error),
                    t("tonies.title"),
                );
                return;
            }
        }
        if (hasRandomChapterChange) {
            try {
                await api.apiPostTeddyCloudContentJson(
                    tonieCard.ruid,
                    `random_chapter=${randomChapter ? "true" : "false"}`,
                    overlay,
                );
            } catch (error) {
                addNotification(
                    NotificationTypeEnum.Error,
                    t("tonies.randomChapter.saveError", {
                        defaultValue: "Zufälliges Kapitel konnte nicht gespeichert werden",
                    }),
                    String(error),
                    t("tonies.title"),
                );
                return;
            }
        }
        const hasBaseChanges =
            selectedSource !== (tonieCard.source || "") ||
            selectedModel !== (tonieCard.tonieInfo.model || "");
        if (hasBaseChanges) {
            await handleBaseSaveChanges();
        } else if (hasRotationChanges || hasRandomChapterChange) {
            await fetchUpdatedTonieCard();
            handleCloseAll(false);
        } else {
            handleCloseAll(false);
        }
    };

    const handleSetAudioFromModel = async () => {
        const model = selectedModel.trim();
        if (!model) return;
        setIsLocatingModelAudio(true);
        try {
            const result = await locateModelAudioInLibrary(model, overlay);
            if (result.path) {
                setLocatedModelAudio({ model, path: result.path });
                setSelectedSource(result.path);
                setTempSelectedSource(result.path);
                setInputValidationSource({ validateStatus: "", help: "" });
            } else {
                setInputValidationSource({
                    validateStatus: "warning",
                    help: result.hasMapping
                        ? t("tonies.editModal.setAudioFromModelUnavailableInLibrary")
                        : t("tonies.editModal.setAudioFromModelNoMapping"),
                });
            }
        } finally {
            setIsLocatingModelAudio(false);
        }
    };

    const currentModelForTooltip = (selectedModel || tonieCard.tonieInfo.model || "").trim();
    const modelInfoFromTonie = selectedModel as unknown as TooltipInfo;
    const audioInfoFromSource: TooltipInfo = selectedAudioInfo ?? {};

    const renderInfoTooltip = (
        kind: "model" | "audio",
        modelName: string,
        includeAudioPath: boolean,
        overrideAudioPath?: string,
    ) => {
        const info = getInfoForTooltip({
            kind,
            modelName,
            tooltipInfoByModel,
            modelInfoFromTonie,
            audioInfoFromSource,
        });
        const headingKey =
            kind === "audio"
                ? "tonies.editModal.audioInfoHeading"
                : "tonies.editModal.modelInfoHeading";
        const headingDefault = kind === "audio" ? "Audio Info" : "Model Info";
        const audioPath = (overrideAudioPath || selectedSource || tonieCard.source || "").trim();
        const rows = [
            { label: t("tonies.infoModal.model", { defaultValue: "Model" }), value: info?.model },
            { label: t("tonies.infoModal.series", { defaultValue: "Series" }), value: info?.series },
            { label: t("tonies.infoModal.episode", { defaultValue: "Episode" }), value: info?.episode },
            includeAudioPath && audioPath
                ? { label: t("tonies.infoModal.source", { defaultValue: "Source" }), value: audioPath }
                : null,
        ].filter((r): r is { label: string; value: string } => Boolean(r && r.value));

        return (
            <div>
                <div style={{ fontWeight: 600, marginBottom: 4 }}>
                    {t(headingKey, { defaultValue: headingDefault })}
                </div>
                {rows.map((r) => (
                    <div key={r.label} style={{ fontSize: 12 }}>
                        <strong>{r.label}:</strong> {r.value}
                    </div>
                ))}
            </div>
        );
    };

    const editModalTitle = (
        <>
            <h3>
                {t("tonies.editModal.title")} ({tonieCard.uid})
            </h3>
            {modelTitle ? (
                <>
                    <br />
                    {modelTitle}
                </>
            ) : (
                ""
            )}
        </>
    );

    return (
        <>
            {isSelectFileModalOpen && (
                <SelectAudioModal
                    open={isSelectFileModalOpen}
                    onClose={() => {
                        setTempSelectedSource(selectedSource);
                        setSelectFileModalOpen(false);
                    }}
                    onSelect={(result) => {
                        if (fileSelectTarget === "rotation") {
                            setRotationSources((prev) => [...prev, result.path]);
                        } else {
                            setPickedSource(result);
                            setSelectedSource(result.path);
                            setTempSelectedSource(result.path);
                        }
                        setSelectFileModalOpen(false);
                    }}
                    keySelectFileFileBrowser={keySelectFileFileBrowser}
                    initialPath={tempSelectedSource || selectedSource}
                />
            )}

            {isEditModalOpen && (
                <EditTonieModal
                    open={isEditModalOpen}
                    title={editModalTitle}
                    onCancel={() => handleCloseAll(false)}
                    onSave={handleSaveChanges}
                    selectedSource={selectedSource}
                    onSelectedSourceChange={(value) => {
                        setSelectedSource(value);
                        setTempSelectedSource(value);
                    }}
                    originalSource={tonieCard.source || ""}
                    inputValidationSource={inputValidationSource}
                    setInputValidationSource={setInputValidationSource}
                    keyRadioStreamSearch={keyRadioStreamSearch}
                    onSearchRadioChange={(newValue) => setSelectedSource(newValue)}
                    selectedModel={selectedModel}
                    onSelectedModelChange={(value) => {
                        setSelectedModel(value);
                        setInputValidationModel({ validateStatus: "", help: "" });
                        if (!value) {
                            setSelectedModelDisplayText("");
                        } else if (value === tonieCard.tonieInfo.model) {
                            const m = tonieCard.tonieInfo.model || "";
                            const s = tonieCard.tonieInfo.series || "";
                            const e = tonieCard.tonieInfo.episode || "";
                            setSelectedModelDisplayText(
                                m && s ? `[${m}] ${s}${e ? ` - ${e}` : ""}` : "",
                            );
                        }
                    }}
                    originalModel={tonieCard.tonieInfo.model || ""}
                    inputValidationModel={inputValidationModel}
                    setInputValidationModel={setInputValidationModel}
                    keyTonieArticleSearch={keyTonieArticleSearch}
                    onSearchModelChange={() => undefined}
                    hasPendingChanges={hasPendingChanges}
                    onOpenFileSelectModal={() => {
                        setFileSelectTarget("source");
                        setKeySelectFileFileBrowser((prev) => prev + 1);
                        setSelectFileModalOpen(true);
                    }}
                    rotationMode={rotationMode}
                    onRotationModeChange={setRotationMode}
                    rotationSources={rotationSources}
                    onRotationSourcesChange={setRotationSources}
                    rotationIndex={tonieCard.rotationIndex ?? 0}
                    onOpenRotationFileSelectModal={() => {
                        setFileSelectTarget("rotation");
                        setKeySelectFileFileBrowser((prev) => prev + 1);
                        setSelectFileModalOpen(true);
                    }}
                    randomChapter={randomChapter}
                    onRandomChapterChange={setRandomChapter}
                    trackCount={
                        tonieCard.trackSeconds?.length ||
                        tonieCard.sourceInfo?.tracks?.length ||
                        tonieCard.tonieInfo?.tracks?.length ||
                        0
                    }
                    modelAudioPath={modelAudioPath}
                    onSetAudioFromModel={handleSetAudioFromModel}
                    isLocatingModelAudio={isLocatingModelAudio}
                    modelDisplayText={selectedModelDisplayText}
                    onCreateNewModel={() => setIsCreateModelModalOpen(true)}
                    onEditModel={() => setIsEditModelModalOpen(true)}
                    isSelectedModelCustom={isSelectedModelCustom}
                    modelReadOnly={false}
                    onModelSelectResult={(result) => {
                        setSelectedModel(result.value);
                        setSelectedModelDisplayText(result.selectionText);
                    }}
                    modelInfoTooltip={
                        currentModelForTooltip
                            ? renderInfoTooltip(
                                  "model",
                                  currentModelForTooltip,
                                  Boolean(modelAudioPath),
                                  modelAudioPath || undefined,
                              )
                            : undefined
                    }
                    audioInfoTooltip={
                        audioModel ? renderInfoTooltip("audio", audioModel, true) : undefined
                    }
                    audioModel={audioModel}
                    onSetModelFromAudio={() => {
                        const m = audioModel;
                        if (!m) return;
                        setSelectedModel(m);
                        const series = (audioInfoFromSource?.series || "").trim();
                        const episode = (audioInfoFromSource?.episode || "").trim();
                        setSelectedModelDisplayText(
                            series ? `[${m}] ${series}${episode ? ` - ${episode}` : ""}` : `[${m}]`,
                        );
                    }}
                />
            )}

            {isEditModelModalOpen && (
                <CustomModelEditor
                    open={isEditModelModalOpen}
                    onClose={() => setIsEditModelModalOpen(false)}
                    mode="edit-single"
                    initialModel={selectedModel}
                    onUpdated={(model, selectionText) => {
                        setSelectedModel(model);
                        setSelectedModelDisplayText(selectionText || `[${model}]`);
                        setIsEditModelModalOpen(false);
                        setIsEditModalOpen(true);
                    }}
                />
            )}

            {isCreateModelModalOpen && (
                <CustomModelEditor
                    open={isCreateModelModalOpen}
                    onClose={() => setIsCreateModelModalOpen(false)}
                    mode="create-single"
                    onCreated={(model, selectionText) => {
                        setSelectedModel(model);
                        setSelectedModelDisplayText(selectionText || `[${model}]`);
                        setIsCreateModelModalOpen(false);
                        setIsEditModalOpen(true);
                    }}
                />
            )}
        </>
    );
};
