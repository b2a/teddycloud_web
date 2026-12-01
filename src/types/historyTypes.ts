export interface TonieHistoryEntry {
    id: number;
    timestamp: number;
    eventType: "rtnl" | "cloud_content" | "cloud_claim" | "last_seen" | string;
    boxId: string;
    boxName: string;
    boxModel: string;
    ruid: string;
    uid: string;
    model: string;
    series: string;
    episode: string;
    title: string;
    picture: string;
    language: string;
    source: string;
    sourceType: string;
    sourceModel: string;
    sourceSeries: string;
    sourceEpisode: string;
    sourceTitle: string;
    sourcePicture: string;
    contentPath: string;
    audioId: number;
    lengthSeconds: number;
    trackCount: number;
    tracks: string[];
    live: boolean;
    nocloud: boolean;
    valid: boolean;
    exists: boolean;
}

export interface TonieHistoryResponse {
    history: TonieHistoryEntry[];
    total: number;
}
