# Dates and time zones

This page explains how the nodes read a date and time, which time zone they use, and how they show
a time in the outputs.

## The forms of a date and time

Start, End, Until, Valid From, Valid Until, From and To are text fields. The node reads these
forms:

| Form | Examples | Read as |
| --- | --- | --- |
| ISO 8601 without an offset | `2026-10-27 10:00`, `2026-10-27T10:00:00` | Local time in the time zone of the step |
| ISO 8601 with an offset | `2026-10-27T10:00:00+01:00`, `2026-10-27T09:00:00Z` | That exact time |
| Date with dots, day first | `27.10.2026 10:00`, `27.10.2026 10:00:00`, `27.10.2026, 10:00` | Local time |
| Date with slashes, only when the day is above 12 | `27/10/2026 10:00` (day first), `10/27/2026 10:00` (month first) | Local time |
| Unix time: exactly 10 digits (seconds, a fraction allowed) or 13 digits (milliseconds) | `1793091600`, `1793091600.5`, `1793091600000` | That exact time |

Seconds are optional. An expression can also give a JavaScript `Date`, a luxon `DateTime` such as
`{{ $now.plus({ days: 1 }) }}`, or a number such as `{{ $now.toSeconds() }}`.

The node reads every number of exactly 10 or 13 digits as Unix time. It does this also for a
compact date and hour, such as `2026102710`. Write a date and hour with dots or dashes, such as
`27.10.2026 10:00`.

## The values that the node refuses

For these values, the node stops before it changes anything, with a message that names the field:

- A slash date whose first two parts are both 12 or less:
  `Start: 05/10/2026 is ambiguous. Use 05.10.2026 or 2026-10-05.`
- A two-digit year (`27.10.26`), a date without a time, a date or a time that does not exist, a
  year before 1971, and a luxon `DateTime` that is not valid. Until of Meeting > Create and Update
  takes a date without a time, such as `2026-12-31`: it means the end of that day.
- Natural language, month names and the 12-hour clock (`Oct 27, 2026 10:00 AM`). Change such a
  value into a luxon `DateTime` in an expression first.
- A local time that the clocks skip in spring, for example `2026-03-29 02:30` in Europe/Berlin.

## Clock changes

A local time that occurs twice, in the autumn night when the clocks go back, counts as the earlier
one: `2026-10-25 02:30` in Europe/Berlin is `2026-10-25T00:30:00Z`. For the second one, give the
offset: `2026-10-25T02:30:00+01:00`.

## The time zone of a step

The time zone of a step reads every value without an offset, and it formats the Local outputs:

| Operation | Time zone of the step |
| --- | --- |
| Meeting > Create | Additional Fields > Time Zone, else the time zone of the workflow |
| Meeting > Update | Update Fields > Time Zone, else the time zone of the workflow |
| Guest Link > Create, Find or Create | Additional Fields > Time Zone, else the time zone of the workflow |
| Guest Link > Update | Options > Time Zone, else the time zone of the workflow |
| Every other operation and every trigger event | The time zone of the workflow |

- Set the time zone of each workflow in the workflow **Settings > Timezone**. A workflow without
  one gets the time zone of the n8n server (`GENERIC_TIMEZONE`), whose default is
  `America/New_York`.
- When that name is not a valid time zone, the node uses `Europe/Berlin`. It also does this when
  n8n gives the value `DEFAULT` for a workflow without a time zone of its own. Other n8n nodes can
  then use the time zone of the server. So check the Local outputs: they show which time zone the
  node used.
- With `Local` in a Time Zone field, alfaview gets `Local`, and the node reads the dates in the
  time zone of the workflow.
- Meeting > Create sends the Time Zone field to alfaview, else the time zone of the workflow. In
  this time zone, alfaview shows the meeting times to the invitees.
- Meeting > Update sends the Time Zone field when the field has a value. Without it, the meeting
  keeps its time zone, and the node reads Start, End and Until in the time zone of the workflow.
- On guest links, Time Zone does two jobs. It reads Valid From and Valid Until, and it sets the
  time zone of the email of alfaview. Use the time zone of the event. To show each guest their own
  time zone in the email, give Valid From and Valid Until with an offset.
- The times in the From List labels of meetings and guest links use the time zone of the workflow,
  without its name.

## Local outputs

The outputs give a Local text next to each schedule time:

- Meetings: `startLocal` and `endLocal`.
- Guest links and group links: `validFromLocal` and `validUntilLocal`.
- Attendance > Get for Guest Link: `windowFromLocal` and `windowToLocal`.
- Company > Get Statistics: `fromLocal` and `toLocal`.

A Local text looks like `2026-10-27 10:00 Europe/Berlin`. The Local texts are for people to read.
To give a time to another alfaview node, use the field without Local, for example `start`.

## Related pages

- [Operations and trigger events](operations.md): the date and time fields of each operation.
- [Limits](limits.md): the limits of recurring meetings and of the attendance.
- [Troubleshooting](troubleshooting.md#a-date-is-refused-as-ambiguous): a date that the node
  refuses as ambiguous.
