import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
    Button,
    Checkbox,
    Empty,
    Flex,
    Input,
    Popover,
    Popconfirm,
    Select,
    Space,
    Table,
    Tag,
    Tooltip,
    Typography,
    message,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
    CloudDownloadOutlined,
    DeleteOutlined,
    DownloadOutlined,
    FileOutlined,
    HistoryOutlined,
    ReloadOutlined,
    SearchOutlined,
    SettingOutlined,
    SoundOutlined,
    WifiOutlined,
} from "@ant-design/icons";

import { defaultAPIConfig } from "../../../config/defaultApiConfig";
import { TeddyCloudApi } from "../../../api";
import { TonieHistoryEntry } from "../../../types/historyTypes";
import { backendUrl } from "../../../utils/basePath";

const { Text } = Typography;

const api = new TeddyCloudApi(defaultAPIConfig());

const formatTimestamp = (ts: number, locale: string): string => {
    if (!ts) return "—";
    try {
        return new Date(ts * 1000).toLocaleString(locale, {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
        });
    } catch {
        return new Date(ts * 1000).toISOString();
    }
};

const formatRelativeTime = (ts: number, t: (key: string, opts?: any) => string): string => {
    if (!ts) return "";
    const diffSec = Math.max(0, Math.floor(Date.now() / 1000) - ts);
    if (diffSec < 60) return t("tonies.history.justNow", { defaultValue: "gerade eben" });
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60)
        return t("tonies.history.minutesAgo", {
            count: diffMin,
            defaultValue: `vor ${diffMin} Min.`,
        });
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24)
        return t("tonies.history.hoursAgo", {
            count: diffHours,
            defaultValue: `vor ${diffHours} Std.`,
        });
    const diffDays = Math.floor(diffHours / 24);
    return t("tonies.history.daysAgo", {
        count: diffDays,
        defaultValue: `vor ${diffDays} T.`,
    });
};

const formatDuration = (seconds: number): string => {
    if (!seconds || seconds <= 0) return "—";
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    if (hrs > 0) {
        return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${mins}:${String(secs).padStart(2, "0")}`;
};

const resolveImageSrc = (pic?: string): string => {
    if (!pic) return backendUrl("/img_unknown.png");
    if (pic.startsWith("http://") || pic.startsWith("https://")) return pic;
    return backendUrl(pic.startsWith("/") ? pic : `/${pic}`);
};

const ALL_COLUMN_KEYS = [
    "timestamp",
    "picture",
    "tonie",
    "source",
    "tracks",
    "duration",
    "box",
    "eventType",
    "model",
    "uid",
    "ruid",
    "audioId",
    "status",
    "actions",
] as const;

type ColumnKey = (typeof ALL_COLUMN_KEYS)[number];

const DEFAULT_VISIBLE_COLUMNS: ColumnKey[] = [
    "timestamp",
    "picture",
    "tonie",
    "source",
    "tracks",
    "duration",
    "box",
    "eventType",
    "model",
    "uid",
    "audioId",
    "status",
    "actions",
];

export const TonieHistoryList: React.FC = () => {
    const { t, i18n } = useTranslation();
    const [entries, setEntries] = useState<TonieHistoryEntry[]>([]);
    const [loading, setLoading] = useState<boolean>(true);
    const [searchText, setSearchText] = useState<string>("");
    const [selectedBox, setSelectedBox] = useState<string>("all");
    const [selectedEventType, setSelectedEventType] = useState<string>("all");
    const [visibleColumns, setVisibleColumns] = useState<ColumnKey[]>(DEFAULT_VISIBLE_COLUMNS);

    const fetchHistory = useCallback(
        async (silent = false) => {
            if (!silent) setLoading(true);
            try {
                const data = await api.apiGetHistory();
                setEntries(Array.isArray(data?.history) ? data.history : []);
            } catch (err) {
                console.error("Failed to fetch tonie history:", err);
                if (!silent) {
                    message.error(
                        t("tonies.history.fetchError", {
                            defaultValue: "Historie konnte nicht geladen werden.",
                        }),
                    );
                }
            } finally {
                if (!silent) setLoading(false);
            }
        },
        [t],
    );

    useEffect(() => {
        void fetchHistory();
    }, [fetchHistory]);

    // Live auto-refresh via SSE when a new Tonie is placed
    useEffect(() => {
        let es: EventSource | null = null;
        try {
            es = new EventSource(backendUrl("/api/sse"));
            const onHistoryUpdate = () => {
                void fetchHistory(true);
            };
            es.addEventListener("historyUpdate", onHistoryUpdate);
            return () => {
                es?.removeEventListener("historyUpdate", onHistoryUpdate);
                es?.close();
            };
        } catch {
            return undefined;
        }
    }, [fetchHistory]);

    const boxOptions = useMemo(() => {
        const map = new Map<string, string>();
        for (const entry of entries) {
            const key = entry.boxId || entry.boxName || "Default";
            const label = entry.boxName || entry.boxId || "Default";
            if (!map.has(key)) {
                map.set(key, label);
            }
        }
        return Array.from(map.entries()).map(([value, label]) => ({ value, label }));
    }, [entries]);

    const filteredEntries = useMemo(() => {
        const q = searchText.trim().toLowerCase();
        return entries.filter((entry) => {
            if (selectedBox !== "all") {
                const boxKey = entry.boxId || entry.boxName || "Default";
                if (boxKey !== selectedBox) return false;
            }
            if (selectedEventType !== "all" && entry.eventType !== selectedEventType) {
                return false;
            }
            if (!q) return true;

            const haystack = [
                entry.series,
                entry.episode,
                entry.title,
                entry.sourceSeries,
                entry.sourceEpisode,
                entry.sourceTitle,
                entry.source,
                entry.sourceType,
                entry.contentPath,
                entry.boxName,
                entry.boxId,
                entry.model,
                entry.sourceModel,
                entry.uid,
                entry.ruid,
                entry.audioId ? String(entry.audioId) : "",
                ...(entry.tracks || []),
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase();

            return haystack.includes(q);
        });
    }, [entries, searchText, selectedBox, selectedEventType]);

    const handleClearHistory = async () => {
        try {
            await api.apiClearHistory();
            setEntries([]);
            message.success(
                t("tonies.history.cleared", { defaultValue: "Historie wurde geleert." }),
            );
        } catch {
            message.error(
                t("tonies.history.clearError", {
                    defaultValue: "Historie konnte nicht geleert werden.",
                }),
            );
        }
    };

    const handleDeleteEntry = async (id: number) => {
        try {
            await api.apiDeleteHistoryEntry(id);
            setEntries((prev) => prev.filter((e) => e.id !== id));
        } catch {
            message.error(
                t("tonies.history.deleteError", {
                    defaultValue: "Eintrag konnte nicht gelöscht werden.",
                }),
            );
        }
    };

    const handleExportCsv = () => {
        const headers = [
            "Timestamp",
            "Box",
            "BoxId",
            "EventType",
            "Series",
            "Episode",
            "Title",
            "Model",
            "Source",
            "SourceType",
            "ContentPath",
            "Tracks",
            "TrackCount",
            "LengthSeconds",
            "UID",
            "rUID",
            "AudioID",
            "Live",
            "NoCloud",
            "Exists",
        ];
        const esc = (v: unknown) => {
            const s = String(v ?? "");
            if (s.includes('"') || s.includes(",") || s.includes("\n") || s.includes(";")) {
                return `"${s.replace(/"/g, '""')}"`;
            }
            return s;
        };
        const rows = filteredEntries.map((e) =>
            [
                formatTimestamp(e.timestamp, i18n.language || "de-DE"),
                e.boxName,
                e.boxId,
                e.eventType,
                e.series,
                e.episode,
                e.title,
                e.model,
                e.source,
                e.sourceType,
                e.contentPath,
                (e.tracks || []).join(" | "),
                e.trackCount,
                e.lengthSeconds,
                e.uid,
                e.ruid,
                e.audioId || "",
                e.live,
                e.nocloud,
                e.exists,
            ]
                .map(esc)
                .join(";"),
        );
        const csv = "\uFEFF" + [headers.join(";"), ...rows].join("\n");
        const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `teddycloud-history-${new Date().toISOString().slice(0, 10)}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    const renderEventTag = (eventType: string) => {
        switch (eventType) {
            case "rtnl":
                return (
                    <Tag icon={<WifiOutlined />} color="green">
                        {t("tonies.history.eventRtnl", { defaultValue: "Live (RTNL)" })}
                    </Tag>
                );
            case "cloud_content":
                return (
                    <Tag icon={<CloudDownloadOutlined />} color="blue">
                        {t("tonies.history.eventCloudContent", { defaultValue: "Cloud Content" })}
                    </Tag>
                );
            case "cloud_claim":
                return (
                    <Tag icon={<CloudDownloadOutlined />} color="purple">
                        {t("tonies.history.eventCloudClaim", { defaultValue: "Cloud Claim" })}
                    </Tag>
                );
            case "last_seen":
                return (
                    <Tag icon={<HistoryOutlined />} color="default">
                        {t("tonies.history.eventLastSeen", { defaultValue: "Zuletzt gesehen" })}
                    </Tag>
                );
            default:
                return <Tag>{eventType}</Tag>;
        }
    };

    const columnLabels: Record<ColumnKey, string> = {
        timestamp: t("tonies.history.colTimestamp", { defaultValue: "Zeitpunkt" }),
        picture: t("tonies.history.colPicture", { defaultValue: "Bild" }),
        tonie: t("tonies.history.colTonie", { defaultValue: "Tonie" }),
        source: t("tonies.history.colSource", { defaultValue: "Datei / Quelle" }),
        tracks: t("tonies.history.colTracks", { defaultValue: "Lieder / Tracks" }),
        duration: t("tonies.history.colDuration", { defaultValue: "Laufzeit" }),
        box: t("tonies.history.colBox", { defaultValue: "Toniebox" }),
        eventType: t("tonies.history.colEvent", { defaultValue: "Ereignis" }),
        model: t("tonies.history.colModel", { defaultValue: "Modell" }),
        uid: t("tonies.history.colUid", { defaultValue: "UID" }),
        ruid: t("tonies.history.colRuid", { defaultValue: "rUID" }),
        audioId: t("tonies.history.colAudioId", { defaultValue: "Audio-ID" }),
        status: t("tonies.history.colStatus", { defaultValue: "Status" }),
        actions: t("tonies.history.colActions", { defaultValue: "Aktion" }),
    };

    const allColumns: (ColumnsType<TonieHistoryEntry>[number] & { key: ColumnKey })[] = [
        {
            key: "timestamp",
            title: columnLabels.timestamp,
            dataIndex: "timestamp",
            width: 175,
            fixed: "left",
            defaultSortOrder: "descend",
            sorter: (a, b) => a.timestamp - b.timestamp,
            render: (ts: number) => (
                <div>
                    <div style={{ fontWeight: 500, whiteSpace: "nowrap" }}>
                        {formatTimestamp(ts, i18n.language || "de-DE")}
                    </div>
                    <Text type="secondary" style={{ fontSize: 12 }}>
                        {formatRelativeTime(ts, t)}
                    </Text>
                </div>
            ),
        },
        {
            key: "picture",
            title: columnLabels.picture,
            dataIndex: "picture",
            width: 64,
            render: (_: string, record: TonieHistoryEntry) => (
                <img
                    src={resolveImageSrc(record.sourcePicture || record.picture)}
                    alt={record.title || record.series || record.ruid}
                    style={{
                        width: 40,
                        height: 40,
                        objectFit: "contain",
                        borderRadius: 4,
                    }}
                    onError={(e) => {
                        (e.currentTarget as HTMLImageElement).src = backendUrl("/img_unknown.png");
                    }}
                />
            ),
        },
        {
            key: "tonie",
            title: columnLabels.tonie,
            dataIndex: "series",
            width: 240,
            sorter: (a, b) =>
                `${a.series} ${a.episode}`.localeCompare(`${b.series} ${b.episode}`),
            render: (_: string, record: TonieHistoryEntry) => {
                const mainTitle =
                    record.series ||
                    record.title ||
                    t("tonies.history.unknownTonie", { defaultValue: "Unbekannter Tonie" });
                const subTitle = record.episode || (record.series ? record.title : "");
                const hasCustomSourceInfo =
                    record.sourceSeries &&
                    (record.sourceSeries !== record.series ||
                        record.sourceEpisode !== record.episode);
                return (
                    <div>
                        <div style={{ fontWeight: 600 }}>{mainTitle}</div>
                        {subTitle && (
                            <Text type="secondary" style={{ fontSize: 12, display: "block" }}>
                                {subTitle}
                            </Text>
                        )}
                        {hasCustomSourceInfo && (
                            <Tag color="cyan" style={{ marginTop: 4, whiteSpace: "normal" }}>
                                {record.sourceSeries}
                                {record.sourceEpisode ? ` – ${record.sourceEpisode}` : ""}
                            </Tag>
                        )}
                    </div>
                );
            },
        },
        {
            key: "source",
            title: columnLabels.source,
            dataIndex: "source",
            width: 260,
            sorter: (a, b) => (a.source || a.contentPath || "").localeCompare(b.source || b.contentPath || ""),
            render: (_: string, record: TonieHistoryEntry) => {
                const fileDisplay = record.source || (record.contentPath ? `content/${record.contentPath}` : "");
                return (
                    <div style={{ maxWidth: 250 }}>
                        {fileDisplay ? (
                            <Tooltip title={fileDisplay}>
                                <Text
                                    code
                                    copyable={{ text: fileDisplay }}
                                    style={{
                                        fontSize: 12,
                                        display: "inline-block",
                                        maxWidth: 230,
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
                        ) : (
                            <Text type="secondary">—</Text>
                        )}
                        {record.sourceType && record.sourceType !== "None" && (
                            <div style={{ marginTop: 4 }}>
                                <Tag color="geekblue">{record.sourceType}</Tag>
                            </div>
                        )}
                    </div>
                );
            },
        },
        {
            key: "tracks",
            title: columnLabels.tracks,
            dataIndex: "tracks",
            width: 260,
            sorter: (a, b) => (a.trackCount || a.tracks?.length || 0) - (b.trackCount || b.tracks?.length || 0),
            render: (tracks: string[], record: TonieHistoryEntry) => {
                const list = Array.isArray(tracks) ? tracks : [];
                const count = record.trackCount || list.length;
                if (list.length === 0 && count === 0) {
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
                                    <Button type="link" size="small" style={{ padding: 0, height: "auto" }}>
                                        {t("tonies.history.showAll", { defaultValue: "alle anzeigen" })}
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
            render: (sec: number) => (
                <Text style={{ whiteSpace: "nowrap" }}>{formatDuration(sec)}</Text>
            ),
        },
        {
            key: "box",
            title: columnLabels.box,
            dataIndex: "boxName",
            width: 150,
            sorter: (a, b) => (a.boxName || "").localeCompare(b.boxName || ""),
            render: (_: string, record: TonieHistoryEntry) => (
                <div>
                    <div style={{ fontWeight: 500 }}>{record.boxName || "Default"}</div>
                    {record.boxId && (
                        <Text type="secondary" style={{ fontSize: 11 }}>
                            {record.boxId}
                        </Text>
                    )}
                </div>
            ),
        },
        {
            key: "eventType",
            title: columnLabels.eventType,
            dataIndex: "eventType",
            width: 140,
            sorter: (a, b) => (a.eventType || "").localeCompare(b.eventType || ""),
            render: (ev: string) => renderEventTag(ev),
        },
        {
            key: "model",
            title: columnLabels.model,
            dataIndex: "model",
            width: 120,
            sorter: (a, b) => (a.model || "").localeCompare(b.model || ""),
            render: (model: string, record: TonieHistoryEntry) => (
                <div>
                    {model ? <Text code>{model}</Text> : <Text type="secondary">—</Text>}
                    {record.sourceModel && record.sourceModel !== model && (
                        <div>
                            <Text type="secondary" style={{ fontSize: 11 }}>
                                Src: {record.sourceModel}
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
            key: "audioId",
            title: columnLabels.audioId,
            dataIndex: "audioId",
            width: 120,
            sorter: (a, b) => (a.audioId || 0) - (b.audioId || 0),
            render: (audioId: number) =>
                audioId ? <Text code>{audioId}</Text> : <Text type="secondary">—</Text>,
        },
        {
            key: "status",
            title: columnLabels.status,
            width: 150,
            render: (_: unknown, record: TonieHistoryEntry) => (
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
                </Space>
            ),
        },
        {
            key: "actions",
            title: columnLabels.actions,
            width: 70,
            fixed: "right",
            render: (_: unknown, record: TonieHistoryEntry) => (
                <Popconfirm
                    title={t("tonies.history.confirmDeleteEntry", {
                        defaultValue: "Eintrag löschen?",
                    })}
                    onConfirm={() => void handleDeleteEntry(record.id)}
                >
                    <Button type="text" danger size="small" icon={<DeleteOutlined />} />
                </Popconfirm>
            ),
        },
    ];

    const displayedColumns = useMemo(
        () => allColumns.filter((col) => visibleColumns.includes(col.key)),
        [allColumns, visibleColumns],
    );

    const columnSelectorContent = (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 320, overflowY: "auto" }}>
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
            <Flex
                wrap="wrap"
                gap={8}
                justify="space-between"
                align="center"
                style={{ marginBottom: 16 }}
            >
                <Space wrap>
                    <Input
                        allowClear
                        prefix={<SearchOutlined />}
                        placeholder={t("tonies.history.searchPlaceholder", {
                            defaultValue: "Suchen (Tonie, Lied, Datei, Box, UID...)",
                        })}
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        style={{ width: 280 }}
                    />
                    <Select
                        value={selectedBox}
                        onChange={setSelectedBox}
                        style={{ minWidth: 160 }}
                        options={[
                            {
                                value: "all",
                                label: t("tonies.history.allBoxes", { defaultValue: "Alle Boxen" }),
                            },
                            ...boxOptions,
                        ]}
                    />
                    <Select
                        value={selectedEventType}
                        onChange={setSelectedEventType}
                        style={{ minWidth: 160 }}
                        options={[
                            {
                                value: "all",
                                label: t("tonies.history.allEvents", {
                                    defaultValue: "Alle Ereignisse",
                                }),
                            },
                            {
                                value: "rtnl",
                                label: t("tonies.history.eventRtnl", { defaultValue: "Live (RTNL)" }),
                            },
                            {
                                value: "cloud_content",
                                label: t("tonies.history.eventCloudContent", {
                                    defaultValue: "Cloud Content",
                                }),
                            },
                            {
                                value: "cloud_claim",
                                label: t("tonies.history.eventCloudClaim", {
                                    defaultValue: "Cloud Claim",
                                }),
                            },
                            {
                                value: "last_seen",
                                label: t("tonies.history.eventLastSeen", {
                                    defaultValue: "Zuletzt gesehen",
                                }),
                            },
                        ]}
                    />
                </Space>

                <Space wrap>
                    <Popover
                        title={t("tonies.history.columns", { defaultValue: "Spalten" })}
                        content={columnSelectorContent}
                        trigger="click"
                        placement="bottomRight"
                    >
                        <Button icon={<SettingOutlined />}>
                            {t("tonies.history.columns", { defaultValue: "Spalten" })}
                        </Button>
                    </Popover>
                    <Button
                        icon={<DownloadOutlined />}
                        onClick={handleExportCsv}
                        disabled={filteredEntries.length === 0}
                    >
                        CSV
                    </Button>
                    <Button icon={<ReloadOutlined />} onClick={() => void fetchHistory()}>
                        {t("tonies.history.refresh", { defaultValue: "Aktualisieren" })}
                    </Button>
                    <Popconfirm
                        title={t("tonies.history.confirmClearTitle", {
                            defaultValue: "Gesamte Historie löschen?",
                        })}
                        description={t("tonies.history.confirmClearDesc", {
                            defaultValue: "Alle gespeicherten Einträge werden dauerhaft entfernt.",
                        })}
                        onConfirm={() => void handleClearHistory()}
                        disabled={entries.length === 0}
                    >
                        <Button danger icon={<DeleteOutlined />} disabled={entries.length === 0}>
                            {t("tonies.history.clear", { defaultValue: "Leeren" })}
                        </Button>
                    </Popconfirm>
                </Space>
            </Flex>

            <Table<TonieHistoryEntry>
                rowKey="id"
                columns={displayedColumns}
                dataSource={filteredEntries}
                loading={loading}
                size="small"
                bordered
                scroll={{ x: "max-content" }}
                pagination={{
                    defaultPageSize: 25,
                    showSizeChanger: true,
                    pageSizeOptions: ["10", "25", "50", "100", "250"],
                    showTotal: (total, range) =>
                        `${range[0]}–${range[1]} / ${total} ${t("tonies.history.entriesUnit", {
                            defaultValue: "Einträge",
                        })}`,
                }}
                locale={{
                    emptyText: (
                        <Empty
                            description={t("tonies.history.empty", {
                                defaultValue:
                                    "Noch keine Einträge vorhanden. Sobald ein Tonie auf die Box gestellt wird, erscheint er hier.",
                            })}
                        />
                    ),
                }}
                expandable={{
                    rowExpandable: (record) =>
                        (record.tracks && record.tracks.length > 0) ||
                        Boolean(record.source) ||
                        Boolean(record.contentPath),
                    expandedRowRender: (record) => (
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
                                        {record.source || `content/${record.contentPath}`}
                                    </Text>
                                </div>
                                {record.tracks && record.tracks.length > 0 && (
                                    <div>
                                        <Text strong>
                                            {t("tonies.history.allTracks", {
                                                defaultValue: "Alle Lieder / Kapitel",
                                            })}
                                            :
                                        </Text>
                                        <ol style={{ margin: "4px 0 0 0", paddingLeft: 20 }}>
                                            {record.tracks.map((tr, idx) => (
                                                <li key={idx}>{tr}</li>
                                            ))}
                                        </ol>
                                    </div>
                                )}
                            </Space>
                        </div>
                    ),
                }}
            />
        </div>
    );
};
