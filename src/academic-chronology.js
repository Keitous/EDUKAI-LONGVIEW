"use strict";

function parseAcademicYear(year) {
    if (typeof year !== "string") {
        throw new Error("INVALID_ACADEMIC_YEAR");
    }

    const match = /^([0-9]{4})-([0-9]{4})$/.exec(year);

    if (!match) {
        throw new Error("INVALID_ACADEMIC_YEAR");
    }

    const start = Number(match[1]);
    const end = Number(match[2]);

    if (start < 1000 || end !== start + 1) {
        throw new Error("INVALID_ACADEMIC_YEAR");
    }

    return start;
}

function prepareAcademicChronology(records) {
    if (!Array.isArray(records)) {
        throw new Error("INVALID_ACADEMIC_RECORDS");
    }

    const seen = new Set();

    const indexed = records.map(record => {
        if (
            !record ||
            typeof record !== "object" ||
            Array.isArray(record)
        ) {
            throw new Error("INVALID_ACADEMIC_RECORD");
        }

        const start = parseAcademicYear(record.year);

        if (seen.has(start)) {
            throw new Error("DUPLICATE_ACADEMIC_YEAR");
        }

        seen.add(start);

        return {
            start,
            record: { ...record }
        };
    });

    indexed.sort((a, b) => a.start - b.start);

    const missingYears = [];

    for (let i = 1; i < indexed.length; i++) {
        for (
            let year = indexed[i - 1].start + 1;
            year < indexed[i].start;
            year++
        ) {
            missingYears.push(
                String(year) + "-" + String(year + 1)
            );
        }
    }

    return {
        records: indexed.map(item => item.record),
        missingYears
    };
}

function mergeMissingYears(first, second) {
    return [...new Set([...first, ...second])]
        .sort((a, b) =>
            parseAcademicYear(a) - parseAcademicYear(b)
        );
}

module.exports = {
    parseAcademicYear,
    prepareAcademicChronology,
    mergeMissingYears
};
