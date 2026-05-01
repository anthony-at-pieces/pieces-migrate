export const REQUIRED_READ_TOOLS_SUMMARIES = [
    'material_identifiers',
    'workstream_summaries_batch_snapshot',
    'annotations_batch_snapshot'
] as const;

export const REQUIRED_READ_TOOLS_EVENTS = ['material_identifiers', 'workstream_events_batch_snapshot'] as const;

export const REQUIRED_READ_TOOLS_ANNOTATIONS = ['material_identifiers', 'annotations_batch_snapshot'] as const;

export const REQUIRED_WRITE_TOOL = 'create_pieces_memory';

export type EndpointClassification =
    | 'read-summaries-capable'
    | 'read-events-capable'
    | 'read-annotations-capable'
    | 'write-capable'
    | 'full-migrate-capable'
    | 'minimal';

export interface CapabilityReport {
    toolNames: Set<string>;
    readStructuredSummaries: boolean;
    readAnnotations: boolean;
    readEvents: boolean;
    createMemories: boolean;
    missingForSummariesMode: string[];
    missingForEventsMode: string[];
    missingForAnnotationsMode: string[];
    classification: EndpointClassification;
}

export function classifyEndpoint(toolNames: string[]): CapabilityReport {
    const names = new Set(toolNames);
    const missingSummaries = REQUIRED_READ_TOOLS_SUMMARIES.filter(t => !names.has(t));
    const missingEvents = REQUIRED_READ_TOOLS_EVENTS.filter(t => !names.has(t));
    const missingAnnotations = REQUIRED_READ_TOOLS_ANNOTATIONS.filter(t => !names.has(t));

    const readStructuredSummaries = missingSummaries.length === 0;
    const readAnnotations = missingAnnotations.length === 0;
    const readEvents = missingEvents.length === 0;
    const createMemories = names.has(REQUIRED_WRITE_TOOL);

    let classification: EndpointClassification = 'minimal';
    if (readStructuredSummaries && readAnnotations && createMemories) {
        classification = 'full-migrate-capable';
    } else if (readStructuredSummaries && readAnnotations) {
        classification = 'read-summaries-capable';
    } else if (readEvents) {
        classification = 'read-events-capable';
    } else if (readAnnotations) {
        classification = 'read-annotations-capable';
    } else if (createMemories) {
        classification = 'write-capable';
    }

    return {
        toolNames: names,
        readStructuredSummaries,
        readAnnotations,
        readEvents,
        createMemories,
        missingForSummariesMode: missingSummaries,
        missingForEventsMode: missingEvents,
        missingForAnnotationsMode: missingAnnotations,
        classification
    };
}

export function requiredMissingForMode(
    report: CapabilityReport,
    mode: 'summaries' | 'events' | 'annotations'
): string[] {
    switch (mode) {
        case 'summaries':
            return report.missingForSummariesMode;
        case 'events':
            return report.missingForEventsMode;
        case 'annotations':
            return report.missingForAnnotationsMode;
        default: {
            const _e: never = mode;
            return _e;
        }
    }
}
