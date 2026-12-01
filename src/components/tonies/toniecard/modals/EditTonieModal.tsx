import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Divider, Form, Input, Modal, Segmented, Space, Switch, Tag, theme, Tooltip, Typography } from "antd";
import {
    ArrowDownOutlined,
    ArrowUpOutlined,
    CloseOutlined,
    DeleteOutlined,
    EditOutlined,
    FolderOpenOutlined,
    InfoCircleOutlined,
    OrderedListOutlined,
    PauseCircleOutlined,
    PlayCircleOutlined,
    PlusOutlined,
    RetweetOutlined,
    RollbackOutlined,
    SaveFilled,
    StepBackwardOutlined,
    StepForwardOutlined,
    SwapOutlined,
} from "@ant-design/icons";

import { ToniesJsonSearch } from "../../common/searches/ToniesJsonSearch";
import { RadioStreamSearch } from "../search/RadioStreamSearch";
import { toModelKey } from "../../utils/modelKey";
import { useAssignSiblingEpisode } from "../hooks/useAssignSiblingEpisode";
import { backendUrl } from "../../../../utils/basePath";

const PLAYABLE_EXT_RE = /\.(taf|mp3|ogg|opus|wav|flac|m4a|aac|webm)$/i;

const resolvePreviewAudioUrl = (rawSource?: string | null): string | null => {
    const src = (rawSource || "").trim();
    if (!src) return null;
    if (/^https?:\/\//i.test(src)) {
        return src;
    }
    if (src.endsWith("/")) {
        return null;
    }
    let special = "";
    let rel = src;
    if (src.startsWith("lib://")) {
        special = "library";
        rel = src.slice("lib://".length);
    } else if (src.startsWith("lib:/")) {
        special = "library";
        rel = src.slice("lib:/".length);
    } else if (src.startsWith("content://")) {
        rel = src.slice("content://".length);
    } else if (src.startsWith("content:/")) {
        rel = src.slice("content:/".length);
    }
    rel = rel.replace(/^\/+/, "");
    if (!rel || !PLAYABLE_EXT_RE.test(rel)) {
        return null;
    }
    const encoded = rel
        .split("/")
        .filter(Boolean)
        .map((seg) => encodeURIComponent(seg))
        .join("/");
    const params = new URLSearchParams();
    if (/\.taf$/i.test(rel)) {
        params.set("ogg", "true");
    }
    if (special) {
        params.set("special", special);
    }
    const qs = params.toString();
    return backendUrl(`/content/${encoded}${qs ? `?${qs}` : ""}`);
};

const { useToken } = theme;
const { Text } = Typography;

type ValidateStatus = "" | "success" | "warning" | "error" | "validating" | undefined;

interface EditTonieModalProps {
    open: boolean;
    title: React.ReactNode;
    onCancel: () => void;
    onSave: () => void;

    // Source
    selectedSource: string;
    onSelectedSourceChange: (value: string) => void;
    originalSource: string;
    inputValidationSource: {
        validateStatus: ValidateStatus;
        help: string;
    };
    setInputValidationSource: (state: { validateStatus: ValidateStatus; help: string }) => void;
    keyRadioStreamSearch: number;
    onSearchRadioChange: (value: string) => void;

    // Model
    selectedModel: string;
    onSelectedModelChange: (value: string) => void;
    originalModel: string;
    inputValidationModel: {
        validateStatus: ValidateStatus;
        help: string;
    };
    setInputValidationModel: (state: { validateStatus: ValidateStatus; help: string }) => void;
    keyTonieArticleSearch: number;
    onSearchModelChange: (value: string) => void;

    hasPendingChanges: boolean;

    // File selection
    onOpenFileSelectModal: () => void;

    // Set audio from model: library path of the model audio, once located on demand
    modelAudioPath?: string | null;
    onSetAudioFromModel?: () => void;
    isLocatingModelAudio?: boolean;

    // Display text for selected model (e.g. "[01-0013] Sample Series - Episode Title")
    modelDisplayText?: string;

    // Create new model
    onCreateNewModel?: () => void;

    // Edit selected model (opens model edit modal on top). Only shown when isSelectedModelCustom is true.
    onEditModel?: () => void;
    isSelectedModelCustom?: boolean;

    /** When true, model is from tonies.json (original) – display only, no edit/remove. Only audio assignment allowed. */
    modelReadOnly?: boolean;

    // Called when user selects a model from search (to update display text)
    onModelSelectResult?: (result: { value: string; selectionText: string }) => void;
    modelInfoTooltip?: React.ReactNode;
    audioInfoTooltip?: React.ReactNode;
    // Model of the selected audio (resolved by the backend)
    audioModel?: string;
    onSetModelFromAudio?: () => void;

    // Rotation / Shuffle playback
    rotationMode?: "off" | "sequential" | "random";
    onRotationModeChange?: (mode: "off" | "sequential" | "random") => void;
    rotationSources?: string[];
    onRotationSourcesChange?: (sources: string[]) => void;
    rotationIndex?: number;
    onOpenRotationFileSelectModal?: () => void;

    // Random chapter start (live stream from random track)
    randomChapter?: boolean;
    onRandomChapterChange?: (enabled: boolean) => void;
    trackCount?: number;
}

export const EditTonieModal: React.FC<EditTonieModalProps> = ({
    open,
    title,
    onCancel,
    onSave,
    selectedSource,
    onSelectedSourceChange,
    originalSource,
    inputValidationSource,
    setInputValidationSource,
    keyRadioStreamSearch,
    onSearchRadioChange,
    selectedModel,
    onSelectedModelChange,
    originalModel,
    inputValidationModel,
    setInputValidationModel,
    keyTonieArticleSearch,
    onSearchModelChange,
    hasPendingChanges,
    onOpenFileSelectModal,
    modelAudioPath,
    onSetAudioFromModel,
    isLocatingModelAudio = false,
    modelDisplayText = "",
    onCreateNewModel,
    onEditModel,
    isSelectedModelCustom = false,
    modelReadOnly = false,
    onModelSelectResult,
    modelInfoTooltip,
    audioInfoTooltip,
    audioModel,
    onSetModelFromAudio,
    rotationMode = "off",
    onRotationModeChange,
    rotationSources = [],
    onRotationSourcesChange,
    rotationIndex = 0,
    onOpenRotationFileSelectModal,
    randomChapter = false,
    onRandomChapterChange,
    trackCount = 0,
}) => {
    const { t } = useTranslation();
    const { token } = useToken();
    const [manualRotationPath, setManualRotationPath] = useState("");
    const [previewSource, setPreviewSource] = useState<string | null>(null);
    const [isPreviewPlaying, setIsPreviewPlaying] = useState<boolean>(false);
    const audioRef = useRef<HTMLAudioElement | null>(null);

    const stopPreview = () => {
        if (audioRef.current) {
            audioRef.current.pause();
            audioRef.current.currentTime = 0;
        }
        setPreviewSource(null);
        setIsPreviewPlaying(false);
    };

    const togglePreview = (sourcePath: string) => {
        const url = resolvePreviewAudioUrl(sourcePath);
        if (!url) return;

        const audio = audioRef.current;
        if (!audio) return;

        if (previewSource === sourcePath) {
            if (audio.paused) {
                void audio.play().catch(() => undefined);
                setIsPreviewPlaying(true);
            } else {
                audio.pause();
                setIsPreviewPlaying(false);
            }
            return;
        }

        audio.pause();
        audio.src = url;
        audio.currentTime = 0;
        setPreviewSource(sourcePath);
        void audio
            .play()
            .then(() => setIsPreviewPlaying(true))
            .catch(() => setIsPreviewPlaying(false));
    };

    useEffect(() => {
        if (!open) {
            stopPreview();
        }
    }, [open]);

    useEffect(() => {
        return () => {
            if (audioRef.current) {
                audioRef.current.pause();
            }
        };
    }, []);

    const {
        nextEpisodeAvailable,
        prevEpisodeAvailable,
        nextEpisodeFile,
        prevEpisodeFile,
        handleAssignNextEpisode,
        handleAssignPrevEpisode,
    } = useAssignSiblingEpisode({
        source: selectedSource,
        onSelectedSourceChange,
        setInputValidationSource,
    });

    const handleClearSource = () => {
        onSelectedSourceChange("");
        setInputValidationSource({ validateStatus: "", help: "" });
    };

    const handleRollbackSource = () => {
        onSelectedSourceChange(originalSource);
        setInputValidationSource({ validateStatus: "", help: "" });
    };

    const handleClearModel = () => {
        onSelectedModelChange("");
        setInputValidationModel({ validateStatus: "", help: "" });
    };

    const handleRollbackModel = () => {
        onSelectedModelChange(originalModel);
        setInputValidationModel({ validateStatus: "", help: "" });
    };

    const normalized = (value?: string | null) =>
        String(value || "")
            .trim()
            .toLowerCase();
    const isSourceUnchanged = selectedSource === (originalSource || "");
    const isModelUnchanged = selectedModel === (originalModel || "");
    const normalizedAudioModel = (audioModel || "").trim();
    const sourceMatchesModelAudio =
        (Boolean(modelAudioPath) && normalized(selectedSource) === normalized(modelAudioPath)) ||
        (Boolean(normalizedAudioModel) &&
            toModelKey(selectedModel) === toModelKey(normalizedAudioModel));
    const showSyncActions = !sourceMatchesModelAudio;
    // The library is only searched for the model audio when the button is clicked.
    const showSetAudioFromModelAction =
        showSyncActions && Boolean(selectedModel.trim()) && Boolean(onSetAudioFromModel);
    const showSetModelFromAudioAction =
        showSyncActions && Boolean(normalizedAudioModel) && Boolean(onSetModelFromAudio);

    const assignNextEpisodeAction = (
        <Tooltip
            key="assignNextEpisode"
            title={
                nextEpisodeAvailable
                    ? t("tonies.assignNextEpisode.action", {
                          file: nextEpisodeFile?.tonieInfo?.episode
                              ? nextEpisodeFile?.tonieInfo?.episode
                              : nextEpisodeFile?.name,
                      })
                    : t("tonies.assignNextEpisode.noneLeft")
            }
        >
            <StepForwardOutlined
                key="assignNextEpisode"
                style={
                    nextEpisodeAvailable
                        ? undefined
                        : { cursor: "default", color: token.colorTextDisabled }
                }
                onClick={nextEpisodeAvailable ? handleAssignNextEpisode : undefined}
            />
        </Tooltip>
    );

    const assignPrevEpisodeAction = (
        <Tooltip
            key="assignPrevEpisode"
            title={
                prevEpisodeAvailable
                    ? t("tonies.assignPrevEpisode.action", {
                          file: prevEpisodeFile?.tonieInfo?.episode
                              ? prevEpisodeFile?.tonieInfo?.episode
                              : prevEpisodeFile?.name,
                      })
                    : t("tonies.assignPrevEpisode.noneLeft")
            }
        >
            <StepBackwardOutlined
                key="assignPrevEpisode"
                style={
                    prevEpisodeAvailable
                        ? undefined
                        : { cursor: "default", color: token.colorTextDisabled }
                }
                onClick={prevEpisodeAvailable ? handleAssignPrevEpisode : undefined}
            />
        </Tooltip>
    );

    return (
        <Modal
            open={open}
            onCancel={onCancel}
            title={title}
            footer={
                <Button type="primary" onClick={onSave} disabled={!hasPendingChanges}>
                    <SaveFilled key="saveClick" /> {t("tonies.editModal.save")}
                </Button>
            }
            width={700}
        >
            <Divider orientation="horizontal" titlePlacement="left">
                {t("tonies.editModal.source")}
            </Divider>
            <div>
                <Form.Item
                    validateStatus={inputValidationSource.validateStatus}
                    help={inputValidationSource.help}
                >
                    <Input
                        key="source"
                        value={selectedSource}
                        width="auto"
                        onChange={(e) => onSelectedSourceChange(e.target.value)}
                        prefix={[
                            <CloseOutlined
                                key="close-source"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={handleClearSource}
                            />,
                            <Divider
                                key="divider-source-1"
                                orientation="vertical"
                                style={{ marginLeft: 2 }}
                            />,
                            <RollbackOutlined
                                key="rollback-source"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={handleRollbackSource}
                                style={{
                                    color: isSourceUnchanged
                                        ? token.colorTextDisabled
                                        : token.colorText,
                                    cursor: isSourceUnchanged ? "default" : "pointer",
                                }}
                                className={isSourceUnchanged ? "disabled" : "enabled"}
                            />,
                            <Divider
                                key="divider-source-2"
                                orientation="vertical"
                                style={{ marginLeft: 2 }}
                            />,
                        ]}
                        suffix={[
                            resolvePreviewAudioUrl(selectedSource) ? (
                                <Tooltip
                                    key="preview-source"
                                    title={
                                        previewSource === selectedSource && isPreviewPlaying
                                            ? t("tonies.rotation.pause", { defaultValue: "Pause" })
                                            : t("tonies.rotation.play", { defaultValue: "Anspielen" })
                                    }
                                >
                                    {previewSource === selectedSource && isPreviewPlaying ? (
                                        <PauseCircleOutlined
                                            onMouseDown={(e) => e.preventDefault()}
                                            onClick={() => togglePreview(selectedSource)}
                                            style={{ cursor: "pointer", color: token.colorPrimary }}
                                        />
                                    ) : (
                                        <PlayCircleOutlined
                                            onMouseDown={(e) => e.preventDefault()}
                                            onClick={() => togglePreview(selectedSource)}
                                            style={{ cursor: "pointer" }}
                                        />
                                    )}
                                </Tooltip>
                            ) : null,
                            resolvePreviewAudioUrl(selectedSource) ? (
                                <Divider
                                    key="divider-source-preview"
                                    orientation="vertical"
                                    style={{ marginLeft: 2 }}
                                />
                            ) : null,
                            audioInfoTooltip ? (
                                <Tooltip
                                    key="audio-info"
                                    trigger={["hover", "click"]}
                                    title={audioInfoTooltip}
                                >
                                    <InfoCircleOutlined onMouseDown={(e) => e.preventDefault()} />
                                </Tooltip>
                            ) : null,
                            audioInfoTooltip ? (
                                <Divider
                                    key="divider-source-info"
                                    orientation="vertical"
                                    style={{ marginLeft: 2 }}
                                />
                            ) : null,
                            prevEpisodeAvailable || nextEpisodeAvailable
                                ? assignPrevEpisodeAction
                                : null,
                            prevEpisodeAvailable || nextEpisodeAvailable
                                ? assignNextEpisodeAction
                                : null,
                            prevEpisodeAvailable || nextEpisodeAvailable ? (
                                <Divider
                                    key="divider-assign-sibling-episode"
                                    orientation="vertical"
                                    style={{ marginLeft: 2 }}
                                />
                            ) : null,
                            <FolderOpenOutlined
                                key="select-file"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={onOpenFileSelectModal}
                            />,
                        ]}
                    />
                    <RadioStreamSearch
                        placeholder={t("tonies.editModal.placeholderSearchForARadioStream")}
                        onChange={onSearchRadioChange}
                        key={keyRadioStreamSearch}
                    />
                    {showSetAudioFromModelAction && (
                        <Form.Item style={{ marginTop: 8, marginBottom: 0 }}>
                            <Button
                                type="default"
                                icon={<SwapOutlined />}
                                loading={isLocatingModelAudio}
                                onClick={() => {
                                    if (modelAudioPath) {
                                        onSelectedSourceChange(modelAudioPath);
                                        setInputValidationSource({ validateStatus: "", help: "" });
                                        return;
                                    }
                                    onSetAudioFromModel?.();
                                }}
                            >
                                {t("tonies.editModal.setAudioFromModel")}
                            </Button>
                        </Form.Item>
                    )}
                </Form.Item>
            </div>

            <Divider orientation="horizontal" titlePlacement="left">
                {t("tonies.editModal.model")}
            </Divider>
            <div>
                {modelReadOnly ? (
                    <Form.Item>
                        <Input
                            value={modelDisplayText || selectedModel || originalModel}
                            readOnly
                            disabled
                            style={{ color: token.colorText, cursor: "default" }}
                            suffix={
                                modelInfoTooltip ? (
                                    <Tooltip trigger={["hover", "click"]} title={modelInfoTooltip}>
                                        <InfoCircleOutlined
                                            onMouseDown={(e) => e.preventDefault()}
                                        />
                                    </Tooltip>
                                ) : null
                            }
                        />
                        <Text
                            type="secondary"
                            style={{ fontSize: 12, display: "block", marginTop: 4 }}
                        >
                            {t("tonies.editModal.modelReadOnlyHint")}
                        </Text>
                    </Form.Item>
                ) : (
                    <Form.Item
                        validateStatus={inputValidationModel.validateStatus}
                        help={inputValidationModel.help}
                    >
                        <Input
                            value={selectedModel}
                            onChange={(e) => onSelectedModelChange(e.target.value)}
                            prefix={
                                <>
                                    <CloseOutlined
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={handleClearModel}
                                        style={{ cursor: "pointer" }}
                                    />
                                    <Divider orientation="vertical" style={{ marginLeft: 2 }} />
                                    <RollbackOutlined
                                        onMouseDown={(e) => e.preventDefault()}
                                        onClick={handleRollbackModel}
                                        style={{
                                            color: isModelUnchanged
                                                ? token.colorTextDisabled
                                                : token.colorText,
                                            cursor: isModelUnchanged ? "default" : "pointer",
                                        }}
                                    />
                                    <Divider orientation="vertical" style={{ marginLeft: 2 }} />
                                </>
                            }
                            suffix={
                                <>
                                    {modelInfoTooltip ? (
                                        <>
                                            <Tooltip
                                                trigger={["hover", "click"]}
                                                title={modelInfoTooltip}
                                            >
                                                <InfoCircleOutlined
                                                    onMouseDown={(e) => e.preventDefault()}
                                                />
                                            </Tooltip>
                                            <Divider
                                                orientation="vertical"
                                                style={{ marginLeft: 2 }}
                                            />
                                        </>
                                    ) : null}
                                    {selectedModel && onEditModel && isSelectedModelCustom ? (
                                        <>
                                            <EditOutlined
                                                onMouseDown={(e) => e.preventDefault()}
                                                onClick={onEditModel}
                                                style={{ cursor: "pointer" }}
                                            />
                                            {onCreateNewModel ? (
                                                <Divider
                                                    orientation="vertical"
                                                    style={{ marginLeft: 2 }}
                                                />
                                            ) : null}
                                        </>
                                    ) : null}
                                    {onCreateNewModel ? (
                                        <PlusOutlined
                                            onMouseDown={(e) => e.preventDefault()}
                                            onClick={onCreateNewModel}
                                            style={{ cursor: "pointer" }}
                                        />
                                    ) : null}
                                </>
                            }
                        />
                        <ToniesJsonSearch
                            placeholder={t("tonies.editModal.placeholderSearchForAModel")}
                            clearInputAfterSelection={true}
                            onChange={onSearchModelChange}
                            onSelectResult={(result) => {
                                onModelSelectResult?.({
                                    value: result.value,
                                    selectionText: result.selectionText,
                                });
                            }}
                            key={keyTonieArticleSearch}
                            showAddCustomTonieButton={false}
                        />
                        {showSetModelFromAudioAction ? (
                            <Form.Item style={{ marginTop: 8, marginBottom: 0 }}>
                                <Button
                                    type="default"
                                    icon={<SwapOutlined />}
                                    onClick={() => {
                                        onSetModelFromAudio?.();
                                        setInputValidationModel({ validateStatus: "", help: "" });
                                    }}
                                >
                                    {t("tonies.editModal.setModelFromAudio")}
                                </Button>
                            </Form.Item>
                        ) : null}
                    </Form.Item>
                )}

                {onRandomChapterChange && (
                    <>
                        <Divider orientation="horizontal" titlePlacement="left">
                            {t("tonies.randomChapter.title", {
                                defaultValue: "Zufälliges Kapitel starten",
                            })}
                        </Divider>
                        <div
                            style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 12,
                                marginBottom: 8,
                            }}
                        >
                            <div>
                                <div style={{ fontWeight: 500 }}>
                                    {t("tonies.randomChapter.label", {
                                        defaultValue:
                                            "Beim Aufsetzen bei einem zufälligen Titel starten (Live-Stream)",
                                    })}
                                </div>
                                <Text type="secondary" style={{ fontSize: 12 }}>
                                    {t("tonies.randomChapter.hint", {
                                        count: trackCount,
                                        defaultValue:
                                            trackCount > 1
                                                ? `Startet bei jedem Aufsetzen zufällig bei einem der ${trackCount} Titel dieses Tonies (aktiviert automatisch Live & NoCloud).`
                                                : "Aktiviert Live & NoCloud und springt bei Multi-Track-Tonies bei jedem Aufsetzen zu einem zufälligen Kapitel.",
                                    })}
                                </Text>
                            </div>
                            <Switch
                                checked={randomChapter}
                                onChange={onRandomChapterChange}
                            />
                        </div>
                    </>
                )}

                {onRotationModeChange && onRotationSourcesChange && (
                    <>
                        <Divider orientation="horizontal" titlePlacement="left">
                            {t("tonies.rotation.title", {
                                defaultValue: "Wiedergabe-Rotation (Nacheinander / Zufällig)",
                            })}
                        </Divider>
                        <div style={{ marginBottom: 8 }}>
                            <Segmented
                                block
                                value={rotationMode}
                                onChange={(val) =>
                                    onRotationModeChange(val as "off" | "sequential" | "random")
                                }
                                options={[
                                    {
                                        value: "off",
                                        label: t("tonies.rotation.modeOff", {
                                            defaultValue: "Aus",
                                        }),
                                    },
                                    {
                                        value: "sequential",
                                        icon: <OrderedListOutlined />,
                                        label: t("tonies.rotation.modeSequential", {
                                            defaultValue: "Nacheinander",
                                        }),
                                    },
                                    {
                                        value: "random",
                                        icon: <RetweetOutlined />,
                                        label: t("tonies.rotation.modeRandom", {
                                            defaultValue: "Zufällig",
                                        }),
                                    },
                                ]}
                            />
                            {rotationMode !== "off" && (
                                <div style={{ marginTop: 10 }}>
                                    <Text
                                        type="secondary"
                                        style={{ fontSize: 12, display: "block", marginBottom: 8 }}
                                    >
                                        {t("tonies.rotation.hint", {
                                            defaultValue:
                                                "Live & NoCloud werden automatisch aktiviert. Bei jedem neuen Abruf wird die nächste bzw. eine zufällige Datei gespielt. Du kannst einzelne Dateien oder ganze Ordner (z. B. lib://MeinOrdner) hinzufügen.",
                                        })}
                                    </Text>
                                    <Space.Compact style={{ width: "100%", marginBottom: 8 }}>
                                        {onOpenRotationFileSelectModal && (
                                            <Button
                                                icon={<FolderOpenOutlined />}
                                                onClick={onOpenRotationFileSelectModal}
                                            >
                                                {t("tonies.rotation.addFromLibrary", {
                                                    defaultValue: "Datei wählen",
                                                })}
                                            </Button>
                                        )}
                                        <Input
                                            placeholder={t("tonies.rotation.manualPlaceholder", {
                                                defaultValue: "lib://Ordner/ oder Datei-Pfad...",
                                            })}
                                            value={manualRotationPath}
                                            onChange={(e) => setManualRotationPath(e.target.value)}
                                            onPressEnter={() => {
                                                const v = manualRotationPath.trim();
                                                if (!v) return;
                                                onRotationSourcesChange([...rotationSources, v]);
                                                setManualRotationPath("");
                                            }}
                                        />
                                        <Button
                                            icon={<PlusOutlined />}
                                            onClick={() => {
                                                const v = manualRotationPath.trim();
                                                if (!v) return;
                                                onRotationSourcesChange([...rotationSources, v]);
                                                setManualRotationPath("");
                                            }}
                                        >
                                            {t("tonies.rotation.add", { defaultValue: "Hinzufügen" })}
                                        </Button>
                                    </Space.Compact>

                                    {rotationSources.length === 0 ? (
                                        <Text type="warning" style={{ fontSize: 12 }}>
                                            {t("tonies.rotation.emptyList", {
                                                defaultValue:
                                                    "Noch keine Dateien oder Ordner in der Rotationsliste.",
                                            })}
                                        </Text>
                                    ) : (
                                        <div
                                            style={{
                                                border: `1px solid ${token.colorBorderSecondary}`,
                                                borderRadius: 6,
                                                maxHeight: 220,
                                                overflowY: "auto",
                                                padding: 4,
                                            }}
                                        >
                                            {rotationSources.map((src, idx) => {
                                                const isNext =
                                                    rotationMode === "sequential" &&
                                                    idx === rotationIndex % rotationSources.length;
                                                const canPreview = Boolean(
                                                    resolvePreviewAudioUrl(src),
                                                );
                                                const isPlayingThis =
                                                    previewSource === src && isPreviewPlaying;
                                                return (
                                                    <div
                                                        key={`${src}-${idx}`}
                                                        style={{
                                                            display: "flex",
                                                            alignItems: "center",
                                                            justifyContent: "space-between",
                                                            gap: 8,
                                                            padding: "4px 6px",
                                                            borderBottom:
                                                                idx < rotationSources.length - 1
                                                                    ? `1px solid ${token.colorSplit}`
                                                                    : undefined,
                                                        }}
                                                    >
                                                        <div
                                                            style={{
                                                                display: "flex",
                                                                alignItems: "center",
                                                                gap: 6,
                                                                minWidth: 0,
                                                                flex: 1,
                                                            }}
                                                        >
                                                            <Tag style={{ margin: 0 }}>
                                                                #{idx + 1}
                                                            </Tag>
                                                            {isNext && (
                                                                <Tag
                                                                    color="green"
                                                                    style={{ margin: 0 }}
                                                                >
                                                                    {t("tonies.rotation.next", {
                                                                        defaultValue: "Nächste",
                                                                    })}
                                                                </Tag>
                                                            )}
                                                            <Text
                                                                code
                                                                ellipsis={{ tooltip: src }}
                                                                style={{ fontSize: 12 }}
                                                            >
                                                                {src}
                                                            </Text>
                                                        </div>
                                                        <Space size={2}>
                                                            {canPreview && (
                                                                <Tooltip
                                                                    title={
                                                                        isPlayingThis
                                                                            ? t("tonies.rotation.pause", {
                                                                                  defaultValue:
                                                                                      "Pause",
                                                                              })
                                                                            : t("tonies.rotation.play", {
                                                                                  defaultValue:
                                                                                      "Anspielen",
                                                                              })
                                                                    }
                                                                >
                                                                    <Button
                                                                        type={
                                                                            isPlayingThis
                                                                                ? "primary"
                                                                                : "text"
                                                                        }
                                                                        size="small"
                                                                        icon={
                                                                            isPlayingThis ? (
                                                                                <PauseCircleOutlined />
                                                                            ) : (
                                                                                <PlayCircleOutlined />
                                                                            )
                                                                        }
                                                                        onClick={() =>
                                                                            togglePreview(src)
                                                                        }
                                                                    />
                                                                </Tooltip>
                                                            )}
                                                            <Button
                                                                type="text"
                                                                size="small"
                                                                disabled={idx === 0}
                                                                icon={<ArrowUpOutlined />}
                                                                onClick={() => {
                                                                    const copy = [...rotationSources];
                                                                    [copy[idx - 1], copy[idx]] = [
                                                                        copy[idx],
                                                                        copy[idx - 1],
                                                                    ];
                                                                    onRotationSourcesChange(copy);
                                                                }}
                                                            />
                                                            <Button
                                                                type="text"
                                                                size="small"
                                                                disabled={
                                                                    idx ===
                                                                    rotationSources.length - 1
                                                                }
                                                                icon={<ArrowDownOutlined />}
                                                                onClick={() => {
                                                                    const copy = [...rotationSources];
                                                                    [copy[idx + 1], copy[idx]] = [
                                                                        copy[idx],
                                                                        copy[idx + 1],
                                                                    ];
                                                                    onRotationSourcesChange(copy);
                                                                }}
                                                            />
                                                            <Button
                                                                type="text"
                                                                danger
                                                                size="small"
                                                                icon={<DeleteOutlined />}
                                                                onClick={() => {
                                                                    if (previewSource === src) {
                                                                        stopPreview();
                                                                    }
                                                                    onRotationSourcesChange(
                                                                        rotationSources.filter(
                                                                            (_, i) => i !== idx,
                                                                        ),
                                                                    );
                                                                }}
                                                            />
                                                        </Space>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </>
                )}

                <div
                    style={{
                        display: previewSource ? "flex" : "none",
                        alignItems: "center",
                        gap: 8,
                        marginTop: 12,
                        padding: "6px 10px",
                        borderRadius: 6,
                        border: `1px solid ${token.colorBorderSecondary}`,
                        background: token.colorFillQuaternary,
                    }}
                >
                    <Button
                        type="primary"
                        size="small"
                        icon={isPreviewPlaying ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
                        onClick={() => previewSource && togglePreview(previewSource)}
                    />
                    <Text
                        code
                        ellipsis={{ tooltip: previewSource || "" }}
                        style={{ fontSize: 12, maxWidth: 200 }}
                    >
                        {previewSource}
                    </Text>
                    <audio
                        ref={audioRef}
                        controls
                        style={{ flex: 1, height: 30, minWidth: 160 }}
                        onPlay={() => setIsPreviewPlaying(true)}
                        onPause={() => setIsPreviewPlaying(false)}
                        onEnded={() => setIsPreviewPlaying(false)}
                    />
                    <Button
                        type="text"
                        size="small"
                        icon={<CloseOutlined />}
                        onClick={stopPreview}
                    />
                </div>
            </div>
        </Modal>
    );
};
