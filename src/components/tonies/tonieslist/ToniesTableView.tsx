import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    Button,
    Checkbox,
    Popover,
    Space,
    Switch,
    Table,
    Tag,
    Tooltip,
    Typography,
    message,
    theme,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
    DownloadOutlined,
    EditOutlined,
    FileOutlined,
    InfoCircleOutlined,
    LoadingOutlined,
    PlayCircleOutlined,
    SettingOutlined,
    SoundOutlined,
    StopOutlined,
    WifiOutlined,
} from "@ant-design/icons";

import { TonieCardProps } from "../../../types/tonieTypes";
import { NotificationTypeEnum } from "../../../types/teddyCloudNotificationTypes";
import { backendUrl } from "../../../utils/basePath";
import { TeddyCloudApi } from "../../../api";
import { defaultAPIConfig } from "../../../config/defaultApiConfig";
import { useAudioContext } from "../../../provider/AudioProvider";
import { useTeddyCloud } from "../../../provider/TeddyCloudProvider";
import TonieInformationModal from "../common/modals/TonieInformationModal";
import { TonieEditModalHost } from "./TonieEditModalHost";
import { toImageSrc } from "../common/utils/imagePathUtils";

const api = new TeddyCloudApi(defaultAPIConfig());

const { Text } = Typography;
const { useToken } = theme;

const formatDuration = (seconds?: number): string => {
    if (!seconds || seconds <= 0) return "—";
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    if (hrs > 0) {
        return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${mins}:${String(secs).padStart(2, "0")}`;
};

const ALL_COLUMN_KEYS = [
    "picture",
    "tonie",
    "lastPlayed",
    "source",
    "tracks",
    "duration",
    "model",
    "uid",
    "ruid",
    "language",
    "randomChapter",
    "status",
    "actions",
] as const;

type ColumnKey = (typeof ALL_COLUMN_KEYS)[number];

const DEFAULT_VISIBLE_COLUMNS: ColumnKey[] = [
    "picture",
    "tonie",
    "lastPlayed",
    "source",
    "tracks",
    "duration",
    "randomChapter",
    "model",
    "uid",
    "status",
    "actions",
];

export interface ToniesTableViewProps {
    tonies: TonieCardProps[];
    lastRUIDs: Array<[string, string, string]>;
    overlay: string;
    readOnly: boolean;
    showSourceInfo: boolean;
    onHide: (ruid: string) => void;
    onUpdate: (updatedTonieCard: TonieCardProps) => void;
    selectionMode?: boolean;
    selectedTonies?: string[];
    onToggleSelect?: (ruid: string) => void;
    onSetSelectedTonies?: (ruids: string[]) => void;
}

export const ToniesTableView: React.FC<ToniesTableViewProps> = ({
    tonies,
    lastRUIDs,
    overlay,
    readOnly,
    showSourceInfo,
    onHide,
    onUpdate,
    selectionMode = false,
    selectedTonies = [],
    onToggleSelect,
    onSetSelectedTonies,
}) => {
    const { t } = useTranslation();
    const { token } = useToken();
    const { playAudio } = useAudioContext();
    const {
        toniesCloudAvailable,
        addNotification,
        addLoadingNotification,
        closeLoadingNotification,
    } = useTeddyCloud();
    const [visibleColumns, setVisibleColumns] = useState<ColumnKey[]>(DEFAULT_VISIBLE_COLUMNS);
    const [infoModalTonie, setInfoModalTonie] = useState<TonieCardProps | null>(null);
    const [editModalTonie, setEditModalTonie] = useState<TonieCardProps | null>(null);
    const [togglingRandomRuid, setTogglingRandomRuid] = useState<string | null>(null);
    const [downloadingRuids, setDownloadingRuids] = useState<Record<string, boolean>>({});

    const handleBackgroundDownload = async (record: TonieCardProps) => {
        const path = record.downloadTriggerUrl;
        if (!path || downloadingRuids[record.ruid]) return;

        const modelTitle =
            record.tonieInfo?.series && record.tonieInfo?.episode
                ? `${record.tonieInfo.series} - ${record.tonieInfo.episode}`
                : record.tonieInfo?.series || record.tonieInfo?.model || "";
        const key = "loading" + record.ruid;
        setDownloadingRuids((prev) => ({ ...prev, [record.ruid]: true }));

        try {
            addLoadingNotification(
                key,
                t("tonies.messages.downloading"),
                t("tonies.messages.downloadingDetails", {
                    model: modelTitle,
                    ruid: record.ruid,
                }).replace(' "" ', " "),
            );

            const response = await api.apiGetTeddyCloudApiRaw(path);
            await response.blob();
            closeLoadingNotification(key);

            addNotification(
                NotificationTypeEnum.Success,
                t("tonies.messages.downloadedFile"),
                t("tonies.messages.downloadedFileDetails", {
                    model: modelTitle,
                    ruid: record.ruid,
                }).replace(' "" ', " "),
                t("tonies.title"),
            );
            const updated = await api.apiGetTagInfo(record.ruid, overlay);
            onUpdate(updated);
        } catch (error) {
            closeLoadingNotification(key);
            addNotification(
                NotificationTypeEnum.Error,
                t("tonies.messages.errorDuringDownload"),
                `${t("tonies.messages.errorDuringDownloadDetails", {
                    model: modelTitle,
                    ruid: record.ruid,
                }).replace(' "" ', "")}${error ?? ""}`,
                t("tonies.title"),
            );
        } finally {
            setDownloadingRuids((prev) => {
                const next = { ...prev };
                delete next[record.ruid];
                return next;
            });
        }
    };

    const handleToggleRandomChapter = async (record: TonieCardProps, checked: boolean) => {
        setTogglingRandomRuid(record.ruid);
        try {
            await api.apiPostTeddyCloudContentJson(
                record.ruid,
                `random_chapter=${checked ? "true" : "false"}`,
                overlay,
            );
            const updated = await api.apiGetTagInfo(record.ruid, overlay);
            onUpdate(updated);
        } catch {
            message.error(
                t("tonies.randomChapter.saveError", {
                    defaultValue: "Zufälliges Kapitel konnte nicht gespeichert werden",
                }),
            );
        } finally {
            setTogglingRandomRuid(null);
        }
    };

    const lastPlayedMap = useMemo(() => {
        const map = new Map<string, Array<{ ruidTime: string; boxName: string }>>();
        for (const [ruid, ruidTime, boxName] of lastRUIDs) {
            if (!ruid) continue;
            const key = ruid.toLowerCase();
            const existing = map.get(key) || [];
            existing.push({ ruidTime, boxName });
            map.set(key, existing);
        }
        return map;
    }, [lastRUIDs]);

    const getPlayedOn = (ruid: string) => lastPlayedMap.get(ruid.toLowerCase()) || [];

    const columnLabels: Record<ColumnKey, string> = {
        picture: t("tonies.history.colPicture", { defaultValue: "Bild" }),
        tonie: t("tonies.history.colTonie", { defaultValue: "Tonie" }),
        lastPlayed: t("tonies.listView.colLastPlayed", { defaultValue: "Zuletzt aufgesteckt" }),
        source: t("tonies.history.colSource", { defaultValue: "Datei / Quelle" }),
        tracks: t("tonies.history.colTracks", { defaultValue: "Lieder / Tracks" }),
        duration: t("tonies.history.colDuration", { defaultValue: "Laufzeit" }),
        model: t("tonies.history.colModel", { defaultValue: "Modell" }),
        uid: t("tonies.history.colUid", { defaultValue: "UID" }),
        ruid: t("tonies.history.colRuid", { defaultValue: "rUID" }),
        language: t("tonies.listView.colLanguage", { defaultValue: "Sprache" }),
        randomChapter: t("tonies.randomChapter.colTitle", { defaultValue: "Zufalls-Kapitel" }),
        status: t("tonies.history.colStatus", { defaultValue: "Status" }),
        actions: t("tonies.history.colActions", { defaultValue: "Aktion" }),
    };

    const allColumns: (ColumnsType<TonieCardProps>[number] & { key: ColumnKey })[] = [
        {
            key: "picture",
            title: columnLabels.picture,
            width: 64,
            fixed: "left",
            render: (_: unknown, record: TonieCardProps) => {
                const pic =
                    (showSourceInfo && record.sourceInfo?.picture) ||
                    record.tonieInfo?.picture ||
                    "/img_unknown.png";
                return (
                    <img
                        src={toImageSrc(pic)}
                        alt={record.tonieInfo?.series || record.ruid}
                        style={{
                            width: 40,
                            height: 40,
                            objectFit: "contain",
                            borderRadius: 4,
                        }}
                        onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src =
                                backendUrl("/img_unknown.png");
                        }}
                    />
                );
            },
        },
        {
            key: "tonie",
            title: columnLabels.tonie,
            width: 250,
            sorter: (a, b) =>
                `${a.tonieInfo?.series || ""} ${a.tonieInfo?.episode || ""}`.localeCompare(
                    `${b.tonieInfo?.series || ""} ${b.tonieInfo?.episode || ""}`,
                ),
            render: (_: unknown, record: TonieCardProps) => {
                const series =
                    record.tonieInfo?.series ||
                    t("tonies.history.unknownTonie", { defaultValue: "Unbekannter Tonie" });
                const episode = record.tonieInfo?.episode || "";
                const hasCustomSource =
                    record.sourceInfo &&
                    (record.sourceInfo.series !== record.tonieInfo?.series ||
                        record.sourceInfo.episode !== record.tonieInfo?.episode) &&
                    (record.sourceInfo.series || record.sourceInfo.episode);

                return (
                    <div>
                        <div style={{ fontWeight: 600 }}>{series}</div>
                        {episode && (
                            <Text type="secondary" style={{ fontSize: 12, display: "block" }}>
                                {episode}
                            </Text>
                        )}
                        {hasCustomSource && (
                            <Tag color="cyan" style={{ marginTop: 4, whiteSpace: "normal" }}>
                                {record.sourceInfo.series}
                                {record.sourceInfo.episode ? ` – ${record.sourceInfo.episode}` : ""}
                            </Tag>
                        )}
                    </div>
                );
            },
        },
        {
            key: "lastPlayed",
            title: columnLabels.lastPlayed,
            width: 210,
            sorter: (a, b) => {
                const aPlayed = getPlayedOn(a.ruid).length > 0 ? 1 : 0;
                const bPlayed = getPlayedOn(b.ruid).length > 0 ? 1 : 0;
                return aPlayed - bPlayed;
            },
            render: (_: unknown, record: TonieCardProps) => {
                const playedOn = getPlayedOn(record.ruid);
                if (playedOn.length === 0) {
                    return <Text type="secondary">—</Text>;
                }
                return (
                    <Space direction="vertical" size={4}>
                        {playedOn.map(({ boxName, ruidTime }, idx) => (
                            <Tag
                                key={idx}
                                icon={<WifiOutlined />}
                                color="processing"
                                style={{
                                    margin: 0,
                                    borderColor: "#1677ff",
                                    fontWeight: 500,
                                }}
                            >
                                {boxName || "Toniebox"}
                                {ruidTime ? ` (${ruidTime})` : ""}
                            </Tag>
                        ))}
                    </Space>
                );
            },
        },
        {
            key: "source",
            title: columnLabels.source,
            dataIndex: "source",
            width: 260,
            sorter: (a, b) => (a.source || "").localeCompare(b.source || ""),
            render: (source: string, record: TonieCardProps) => {
                const fallbackPath = `${record.ruid.slice(0, 8)}/${record.ruid.slice(8)}`;
                const fileDisplay = source || (record.exists ? `content/${fallbackPath}` : "");
                if (!fileDisplay) {
                    return <Text type="secondary">—</Text>;
                }
                return (
                    <Tooltip title={fileDisplay}>
                        <Text
                            code
                            copyable={{ text: fileDisplay }}
                            style={{
                                fontSize: 12,
                                display: "inline-block",
                                maxWidth: 235,
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                                verticalAlign: "bottom",
                            }}
                        >
                            <FileOutlined style={{ marginRight: 4 }} />
                            {fileDisplay}
                        </Text>
                    </Tooltip>
                );
            },
        },
        {
            key: "tracks",
            title: columnLabels.tracks,
            width: 260,
            sorter: (a, b) => {
                const aTracks =
                    (a.sourceInfo?.tracks?.length || a.tonieInfo?.tracks?.length || a.trackSeconds?.length || 0);
                const bTracks =
                    (b.sourceInfo?.tracks?.length || b.tonieInfo?.tracks?.length || b.trackSeconds?.length || 0);
                return aTracks - bTracks;
            },
            render: (_: unknown, record: TonieCardProps) => {
                const list =
                    record.sourceInfo?.tracks && record.sourceInfo.tracks.length > 0
                        ? record.sourceInfo.tracks
                        : record.tonieInfo?.tracks || [];
                const count = list.length || record.trackSeconds?.length || 0;
                if (count === 0) {
                    return <Text type="secondary">—</Text>;
                }
                const preview = list.slice(0, 2);
                const fullListContent = (
                    <ol style={{ margin: 0, paddingLeft: 18, maxHeight: 300, overflowY: "auto" }}>
                        {list.map((tr, idx) => (
                            <li key={idx} style={{ fontSize: 12 }}>
                                {tr}
                            </li>
                        ))}
                    </ol>
                );
                return (
                    <div>
                        <Space size={4} style={{ marginBottom: preview.length > 0 ? 2 : 0 }}>
                            <SoundOutlined />
                            <Text strong style={{ fontSize: 12 }}>
                                {count} {t("tonies.history.tracksUnit", { defaultValue: "Titel" })}
                            </Text>
                            {list.length > 2 && (
                                <Popover
                                    title={t("tonies.history.allTracks", {
                                        defaultValue: "Alle Lieder / Kapitel",
                                    })}
                                    content={fullListContent}
                                    trigger="click"
                                >
                                    <Button
                                        type="link"
                                        size="small"
                                        style={{ padding: 0, height: "auto" }}
                                    >
                                        {t("tonies.history.showAll", {
                                            defaultValue: "alle anzeigen",
                                        })}
                                    </Button>
                                </Popover>
                            )}
                        </Space>
                        {preview.map((tr, idx) => (
                            <div
                                key={idx}
                                style={{
                                    fontSize: 12,
                                    maxWidth: 240,
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                }}
                                title={tr}
                            >
                                {idx + 1}. {tr}
                            </div>
                        ))}
                    </div>
                );
            },
        },
        {
            key: "duration",
            title: columnLabels.duration,
            dataIndex: "lengthSeconds",
            width: 95,
            sorter: (a, b) => (a.lengthSeconds || 0) - (b.lengthSeconds || 0),
            render: (sec?: number) => (
                <Text style={{ whiteSpace: "nowrap" }}>{formatDuration(sec)}</Text>
            ),
        },
        {
            key: "model",
            title: columnLabels.model,
            width: 120,
            sorter: (a, b) => (a.tonieInfo?.model || "").localeCompare(b.tonieInfo?.model || ""),
            render: (_: unknown, record: TonieCardProps) => (
                <div>
                    {record.tonieInfo?.model ? (
                        <Text code>{record.tonieInfo.model}</Text>
                    ) : (
                        <Text type="secondary">—</Text>
                    )}
                    {record.sourceInfo?.model &&
                        record.sourceInfo.model !== record.tonieInfo?.model && (
                            <div>
                                <Text type="secondary" style={{ fontSize: 11 }}>
                                    Src: {record.sourceInfo.model}
                                </Text>
                            </div>
                        )}
                </div>
            ),
        },
        {
            key: "uid",
            title: columnLabels.uid,
            dataIndex: "uid",
            width: 210,
            sorter: (a, b) => (a.uid || "").localeCompare(b.uid || ""),
            render: (uid: string) =>
                uid ? (
                    <Text code copyable style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                        {uid}
                    </Text>
                ) : (
                    "—"
                ),
        },
        {
            key: "ruid",
            title: columnLabels.ruid,
            dataIndex: "ruid",
            width: 175,
            sorter: (a, b) => (a.ruid || "").localeCompare(b.ruid || ""),
            render: (ruid: string) =>
                ruid ? (
                    <Text code copyable style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                        {ruid}
                    </Text>
                ) : (
                    "—"
                ),
        },
        {
            key: "language",
            title: columnLabels.language,
            width: 95,
            sorter: (a, b) =>
                (a.tonieInfo?.language || "").localeCompare(b.tonieInfo?.language || ""),
            render: (_: unknown, record: TonieCardProps) =>
                record.tonieInfo?.language ? (
                    <Tag>{record.tonieInfo.language}</Tag>
                ) : (
                    <Text type="secondary">—</Text>
                ),
        },
        {
            key: "randomChapter",
            title: columnLabels.randomChapter,
            width: 120,
            sorter: (a, b) => Number(Boolean(a.randomChapter)) - Number(Boolean(b.randomChapter)),
            render: (_: unknown, record: TonieCardProps) => {
                const trackCount =
                    record.trackSeconds?.length ||
                    record.sourceInfo?.tracks?.length ||
                    record.tonieInfo?.tracks?.length ||
                    0;
                return (
                    <Tooltip
                        title={t("tonies.randomChapter.label", {
                            defaultValue:
                                "Beim Aufsetzen bei einem zufälligen Titel starten (Live-Stream)",
                        })}
                    >
                        <Switch
                            size="small"
                            checked={Boolean(record.randomChapter)}
                            loading={togglingRandomRuid === record.ruid}
                            disabled={readOnly || (!record.randomChapter && trackCount <= 1)}
                            onChange={(checked) => void handleToggleRandomChapter(record, checked)}
                        />
                    </Tooltip>
                );
            },
        },
        {
            key: "status",
            title: columnLabels.status,
            width: 165,
            render: (_: unknown, record: TonieCardProps) => (
                <Space size={[4, 4]} wrap>
                    {record.exists ? (
                        <Tag color="success">
                            {t("tonies.history.flagExists", { defaultValue: "Vorhanden" })}
                        </Tag>
                    ) : (
                        <Tag color="warning">
                            {t("tonies.history.flagMissing", { defaultValue: "Nicht lokal" })}
                        </Tag>
                    )}
                    {record.live && <Tag color="volcano">Live</Tag>}
                    {record.nocloud && <Tag color="orange">NoCloud</Tag>}
                    {record.claimed && <Tag color="blue">Claimed</Tag>}
                    {record.rotationMode &&
                        record.rotationMode !== "off" &&
                        (record.rotationSources?.length ?? 0) > 0 && (
                            <Tag color="purple">
                                {record.rotationMode === "random"
                                    ? t("tonies.rotation.badgeRandom", {
                                          count: record.rotationSources?.length ?? 0,
                                          defaultValue: `Zufällig (${record.rotationSources?.length ?? 0})`,
                                      })
                                    : t("tonies.rotation.badgeSequential", {
                                          count: record.rotationSources?.length ?? 0,
                                          defaultValue: `Rotation (${record.rotationSources?.length ?? 0})`,
                                      })}
                            </Tag>
                        )}
                </Space>
            ),
        },
        {
            key: "actions",
            title: columnLabels.actions,
            width: 115,
            fixed: "right",
            render: (_: unknown, record: TonieCardProps) => (
                <Space size={4}>
                    {!readOnly && (
                        <Tooltip
                            title={t("tonies.editModal.title", { defaultValue: "Bearbeiten" })}
                        >
                            <Button
                                type="text"
                                size="small"
                                icon={<EditOutlined />}
                                onClick={() => setEditModalTonie(record)}
                            />
                        </Tooltip>
                    )}
                    {record.exists && record.valid && record.audioUrl ? (
                        <Tooltip
                            title={t("tonies.listView.play", { defaultValue: "Abspielen" })}
                        >
                            <Button
                                type="text"
                                size="small"
                                icon={<PlayCircleOutlined />}
                                onClick={() =>
                                    playAudio(
                                        backendUrl(record.audioUrl),
                                        showSourceInfo && record.sourceInfo
                                            ? record.sourceInfo
                                            : record.tonieInfo,
                                        record,
                                    )
                                }
                            />
                        </Tooltip>
                    ) : (
                        record.downloadTriggerUrl &&
                        record.downloadTriggerUrl.length > 0 &&
                        !readOnly &&
                        (!toniesCloudAvailable ? (
                            <Tooltip title={t("tonies.connectionToBoxineNotAvailable")}>
                                <Button
                                    type="text"
                                    size="small"
                                    disabled
                                    icon={
                                        <span
                                            style={{
                                                position: "relative",
                                                display: "inline-block",
                                            }}
                                        >
                                            <StopOutlined
                                                style={{
                                                    position: "absolute",
                                                    top: 2,
                                                    left: 0,
                                                    color: token.colorError,
                                                }}
                                            />
                                            <DownloadOutlined />
                                        </span>
                                    }
                                />
                            </Tooltip>
                        ) : downloadingRuids[record.ruid] ? (
                            <Button
                                type="text"
                                size="small"
                                disabled
                                icon={<LoadingOutlined spin />}
                            />
                        ) : (
                            <Tooltip
                                title={t("tonies.listView.download", {
                                    defaultValue: "Herunterladen",
                                })}
                            >
                                <Button
                                    type="text"
                                    size="small"
                                    icon={<DownloadOutlined />}
                                    onClick={() => handleBackgroundDownload(record)}
                                />
                            </Tooltip>
                        ))
                    )}
                    <Tooltip title={t("tonies.listView.details", { defaultValue: "Details" })}>
                        <Button
                            type="text"
                            size="small"
                            icon={<InfoCircleOutlined />}
                            onClick={() => setInfoModalTonie(record)}
                        />
                    </Tooltip>
                </Space>
            ),
        },
    ];

    const displayedColumns = useMemo(
        () => allColumns.filter((col) => visibleColumns.includes(col.key)),
        [allColumns, visibleColumns],
    );

    const columnSelectorContent = (
        <div
            style={{
                display: "flex",
                flexDirection: "column",
                gap: 6,
                maxHeight: 320,
                overflowY: "auto",
            }}
        >
            {ALL_COLUMN_KEYS.map((key) => (
                <Checkbox
                    key={key}
                    checked={visibleColumns.includes(key)}
                    onChange={(e) => {
                        if (e.target.checked) {
                            setVisibleColumns((prev) =>
                                ALL_COLUMN_KEYS.filter((k) => prev.includes(k) || k === key),
                            );
                        } else {
                            setVisibleColumns((prev) => prev.filter((k) => k !== key));
                        }
                    }}
                >
                    {columnLabels[key]}
                </Checkbox>
            ))}
        </div>
    );

    return (
        <div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
                <Popover
                    title={t("tonies.history.columns", { defaultValue: "Spalten" })}
                    content={columnSelectorContent}
                    trigger="click"
                    placement="bottomRight"
                >
                    <Button size="small" icon={<SettingOutlined />}>
                        {t("tonies.history.columns", { defaultValue: "Spalten" })}
                    </Button>
                </Popover>
            </div>

            <Table<TonieCardProps>
                rowKey="ruid"
                columns={displayedColumns}
                dataSource={tonies}
                size="small"
                bordered
                pagination={false}
                scroll={{ x: "max-content" }}
                rowSelection={
                    selectionMode
                        ? {
                              selectedRowKeys: selectedTonies,
                              onSelect: (record) => onToggleSelect?.(record.ruid),
                              onSelectAll: (selected, _selectedRows, changeRows) => {
                                  if (!onSetSelectedTonies) return;
                                  const changedRuids = changeRows.map((r) => r.ruid);
                                  if (selected) {
                                      const merged = Array.from(
                                          new Set([...selectedTonies, ...changedRuids]),
                                      );
                                      onSetSelectedTonies(merged);
                                  } else {
                                      const removed = new Set(changedRuids);
                                      onSetSelectedTonies(
                                          selectedTonies.filter((id) => !removed.has(id)),
                                      );
                                  }
                              },
                          }
                        : undefined
                }
                onRow={(record) => {
                    const isLastPlayed = getPlayedOn(record.ruid).length > 0;
                    return {
                        style: isLastPlayed
                            ? {
                                  backgroundColor: token.colorInfoBg,
                                  boxShadow: "inset 3px 0 0 #1677ff",
                              }
                            : undefined,
                    };
                }}
                expandable={{
                    rowExpandable: (record) => {
                        const tracks =
                            record.sourceInfo?.tracks?.length
                                ? record.sourceInfo.tracks
                                : record.tonieInfo?.tracks || [];
                        return tracks.length > 0 || Boolean(record.source);
                    },
                    expandedRowRender: (record) => {
                        const tracks =
                            record.sourceInfo?.tracks?.length
                                ? record.sourceInfo.tracks
                                : record.tonieInfo?.tracks || [];
                        const fallbackPath = `${record.ruid.slice(0, 8)}/${record.ruid.slice(8)}`;
                        return (
                            <div style={{ padding: "4px 12px" }}>
                                <Space direction="vertical" size={6} style={{ width: "100%" }}>
                                    <div>
                                        <Text strong>
                                            {t("tonies.history.colSource", {
                                                defaultValue: "Datei / Quelle",
                                            })}
                                            :{" "}
                                        </Text>
                                        <Text code>
                                            {record.source || `content/${fallbackPath}`}
                                        </Text>
                                    </div>
                                    {tracks.length > 0 && (
                                        <div>
                                            <Text strong>
                                                {t("tonies.history.allTracks", {
                                                    defaultValue: "Alle Lieder / Kapitel",
                                                })}
                                                :
                                            </Text>
                                            <ol style={{ margin: "4px 0 0 0", paddingLeft: 20 }}>
                                                {tracks.map((tr, idx) => (
                                                    <li key={idx}>{tr}</li>
                                                ))}
                                            </ol>
                                        </div>
                                    )}
                                </Space>
                            </div>
                        );
                    },
                }}
            />

            {infoModalTonie && (
                <TonieInformationModal
                    open={Boolean(infoModalTonie)}
                    onClose={() => setInfoModalTonie(null)}
                    tonieCardOrTAFRecord={infoModalTonie}
                    showSourceInfo={showSourceInfo}
                    readOnly={readOnly}
                    lastRUIDs={lastRUIDs}
                    onHide={onHide}
                    overlay={overlay}
                />
            )}

            {editModalTonie && (
                <TonieEditModalHost
                    key={editModalTonie.ruid}
                    tonieCard={editModalTonie}
                    overlay={overlay}
                    onClose={() => setEditModalTonie(null)}
                    onUpdate={onUpdate}
                />
            )}
        </div>
    );
};
