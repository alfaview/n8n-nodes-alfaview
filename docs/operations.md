# Operations and trigger events

This page lists each operation of the alfaview node and each event of the alfaview Trigger, with their fields. This page is generated from the node descriptions, so its names and help texts are the ones that n8n shows in the nodes.

The alfaview node has 41 operations on 14 resources. The alfaview Trigger has 9 events.

## Fields

- You choose a room, a department, a user, a meeting, a guest link or a group link From List or By ID. The list of a link field shows the links of the room in the Room field, so choose the room first.
- n8n loads the permission groups, the breakout rooms, the languages and the room types of your plan from alfaview. The Breakout Room field lists the breakout rooms of the room in the Room field, so choose the room first.
- Additional Fields, Update Fields, Filters, Options and the other groups hold optional fields. A field of a group has no value until you add it with the button of the group, such as Add Field. Then it gets the value of the Default column.
- A field of the type date and time is a text field. It takes a local time, such as `2026-10-27 10:00` or `27.10.2026 10:00`. A time with an offset, such as `2026-10-27T10:00:00+01:00`, and a Unix time are exact times. `27/10/2026` works, but the node refuses `05/10/2026`, because the day and the month could be swapped. From another alfaview node, map a time without Local, such as `start` ([The forms of a date and time](dates-and-time-zones.md#the-forms-of-a-date-and-time)).
- The node reads a local time in the Time Zone field of the operation, else in the time zone of the workflow (workflow Settings > Timezone). These operations have a Time Zone field: Guest Link > Create, Guest Link > Find or Create, Guest Link > Update, Meeting > Create and Meeting > Update ([The time zone of a step](dates-and-time-zones.md#the-time-zone-of-a-step)).
- Meeting > Create and Update make a meeting repeat with Repeat, Every, Ends After (Occurrences) and Until of Additional Fields and Update Fields:
  - Repeat is Daily, Weekly, Monthly or Yearly. A weekly series repeats on the weekday of Start, and a monthly series on its day of the month, in the time zone of the meeting.
  - Every is the interval in days, weeks, months or years. With Weekly, 2 repeats the meeting every second week. Its default is 1.
  - Ends After (Occurrences) is the number of occurrences, and Until is the last day on which an occurrence starts. Set one of them, or neither for a series without an end. A date without a time in Until, such as `2026-12-31`, means the end of that day in the time zone of the step.
  - Recurrence Rule takes an RFC 5545 rule, such as `FREQ=WEEKLY;BYDAY=MO,WE`, with or without the prefix `RRULE:`. It overrides Repeat, Every, Ends After (Occurrences) and Until.

  Start is the start of the first occurrence, and End minus Start is the length of each occurrence. In Meeting > Update without Start, alfaview keeps the current start as the start of the first occurrence. Before any request, the node checks these values, with a message that names the field. A rule cannot repeat more often than daily, and it cannot set a time of day, because Start sets the time. Until cannot be in the past or before Start. alfaview checks what the node cannot check, such as a rule whose days never come before Until, or Until in Meeting > Update without Start. Then the node shows the message of alfaview.
- Get Many has Return All and Limit (default 50). The node sorts some results after it reads them: the guest links, the group links, the meetings, and the rooms with a Room Name. There, a limit does not save requests.

## Outputs and errors

- An output gives `null` for a value that is absent, and for a time that alfaview leaves unset. Times are ISO 8601 timestamps. No output holds access keys or the permission lists of a room.
- The `locale` of a user or a guest link is `null` when the user or the link has no language, for which alfaview answers `unknown`.
- Nested values (`quotas`, `features`, `subrooms`, `groupLinks`, `guests`, `periods`) stay nested. The Split Out node splits them into items. A room holds its breakout rooms in `subrooms`, and a participant names their breakout room in `subroomId`: the output keys keep the names of the API.
- A delete returns `{ id, deleted: true }`.
- Attendance > Get for Guest Link gives whether the guest attended, the minutes, the first join and the last leave. Meeting > Create, Get, Update and Cancel give the join URLs of the meeting, such as `guestJoinUrl`. Meeting > Get Many gives no join URLs.
- A link that the node creates gets the origin `n8n` when Origin is empty.
- Meetings, guest links, group links, the attendance of a guest link and the company statistics have a Local text next to each schedule time, such as `startLocal`: `2026-10-27 10:00 Europe/Berlin` ([Dates and time zones](dates-and-time-zones.md)).
- Group Link > Get Many and Guest Link > Get Many give the newest link first. Meeting > Get Many gives the best match first. Participant > Get Many gives the people in the waiting room first, then the longest wait or visit first.
- Each Get Many, Passcode > Get, File Sharing > Get and Attendance > Get for Guest Link give no item when they find nothing. To get an empty item, turn on Always Output Data in the settings of the node. Room > Get, Meeting > Get, Guest Link > Get and Group Link > Get fail when the ID does not exist. Passcode > Get gives no item for a room without a passcode. It fails for a room that alfaview does not find, or that the credential cannot see, with the message `alfaview could not find the room. It was deleted, or this credential cannot see it.`
- With the option Personal data of the credential set to Leave out, the outputs give empty names, email addresses and other personal values ([Data protection](data-protection.md)).
- When alfaview refuses a request, the message says what alfaview refused and what to do ([Troubleshooting](troubleshooting.md)). With Continue On Fail, a failed item becomes an item with `error`, and the other items run.

## Attendance

### Get for Guest Link

Get whether the guest of a guest link attended, and for how long.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | The room of the link. The list of the link field shows the links of this room. If you map the link ID, map the Room ID from the same node. |
| Guest Link | From List or By ID | yes | empty | Map the guest link ID from an earlier node, or choose one. |
| Minimum Minutes to Count as Attended | number, at least 0 | no | `0` | 0 counts every connection, including time in the waiting room. |
| Options > From | date and time | no | empty | Leave empty to use the link's Valid From. Must be less than 39 days ago, because alfaview removes the user IDs and names from attendance after 40 days. |
| Options > To | date and time | no | empty | Leave empty to use the link's Valid Until. At most 26 hours after From. |

## Breakout Room

### Create

Create a breakout room in a room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty |  |
| Breakout Room Name | text | no | empty | Leave empty for a numbered default name. |

### Delete

Delete a breakout room of a room.

Deleting a breakout room cannot be undone.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | The room of the breakout room. The list of the Breakout Room field shows the breakout rooms of this room. |
| Breakout Room Name or ID | list from alfaview | yes | empty | Choose from the list, or specify an ID using an [expression](https://docs.n8n.io/code/expressions/). |

### Update

Rename a breakout room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | The room of the breakout room. The list of the Breakout Room field shows the breakout rooms of this room. |
| Breakout Room Name or ID | list from alfaview | yes | empty | Choose from the list, or specify an ID using an [expression](https://docs.n8n.io/code/expressions/). |
| Breakout Room Name | text | yes | empty | At most 32 bytes: 32 letters without accents, fewer with accents or emoji. |

## Company

### Get Statistics

Get the usage of the company's rooms and meetings per period.

Needs an alfaview credential whose API key belongs to a user with the user permission Manage Company. Such a key can also manage users and rooms: keep the credential in an n8n project that only admins use, and choose it in this node only. Each period is one entry of the list periods.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| From | date and time | yes | empty | At most 61 days ago. |
| To | date and time | yes | empty | At most 32 days after From. |
| Period Length (Hours) | number, 1 to 768 | yes | `24` | 24 gives one period per day. The number of hours between From and To gives one total. The last period ends at To and can be shorter. |

## File Sharing

### Get

Get the file sharing settings and storage limits of a room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty |  |

### Update

Change the file sharing settings of a room.

Fields that you do not add stay unchanged. When file sharing is off for your whole company, it stays off in every room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty |  |
| Update Fields > Default Access to New Files | Downloadable, Hidden or Visible | no | Visible | The access that a new file gets in this room. Hidden: other participants do not see the file. Visible: everyone in the room sees it. Downloadable: everyone in the room can also download it. Moderators can always download files. |
| Update Fields > Enable File Sharing | boolean | no | `false` | Whether people can share files in this room. |
| Update Fields > Participants Can Upload | boolean | no | `false` | Whether participants with the room permission Upload Files can upload files too. When false, only moderators can upload files. |

## Group Link

### Create

Create a group link that many people can share.

People who join with a group link cannot be matched to a person in attendance data. For personal links, use Guest Link > Create.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty |  |
| Description | text | yes | empty | Shown in the list of links, for example Open house. |
| Permission Group Name or ID | list from alfaview | yes | empty | Choose from the list, or specify an ID using an [expression](https://docs.n8n.io/code/expressions/). Everyone who joins with this link gets the permissions of this group. |
| Additional Fields > Allow Dial-In | boolean | no | `false` | Whether people can also join by phone. Needs dial-in in your alfaview plan. |
| Additional Fields > Origin | text | no | empty | Where the link comes from, for example Open house 2026-10-07. The trigger event New Group Link can filter by it. At most 256 characters. |
| Additional Fields > Valid From | date and time | no | empty | Empty means no start limit. |
| Additional Fields > Valid Until | date and time | no | empty | Empty means no end limit. A time in the past is rejected. |

### Delete

Delete a group link.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | The room of the link. The list of the link field shows the links of this room. If you map the link ID, map the Room ID from the same node. |
| Group Link | From List or By ID | yes | empty |  |

### Get

Get a group link with its join URL.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | The room of the link. The list of the link field shows the links of this room. If you map the link ID, map the Room ID from the same node. |
| Group Link | From List or By ID | yes | empty |  |

### Get Many

Retrieve a list of group links.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | no | empty | Leave empty to search all rooms. That needs the user permissions List Rooms and Room Admin. |
| Return All | boolean | no | `false` | Whether to return all results or only up to a given limit. |
| Limit | number, at least 1 | no | `50` | Max number of results to return. Shown when Return All is `false`. |
| Filters > Origin Contains | text | no | empty | Only group links whose origin contains this text, for example n8n. Case does not matter. |

### Update

Change a group link, for example its validity or description.

Fields that you do not add stay unchanged. The join URL stays the same. alfaview sends no email for group links.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | The room of the link. The list of the link field shows the links of this room. If you map the link ID, map the Room ID from the same node. |
| Group Link | From List or By ID | yes | empty |  |
| Update Fields > Allow Dial-In | boolean | no | `false` | Whether people can also join by phone. Needs dial-in in your alfaview plan. |
| Update Fields > Description | text | no | empty |  |
| Update Fields > Permission Group Name or ID | list from alfaview | no | empty | Choose from the list, or specify an ID using an [expression](https://docs.n8n.io/code/expressions/). |
| Update Fields > Valid From | date and time | no | empty |  |
| Update Fields > Valid Until | date and time | no | empty |  |

## Guest Link

### Create

Create a personal guest link for one person in a room.

In a meeting room, only the meeting's creator can create guest links. That is the alfaview user who owns the API key of this credential.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | You can also map a meeting ID. |
| Email Address | text | yes | empty |  |
| Display Name | text | yes | empty | The guest's name in the room. |
| Language | English or German | yes | German | The join page and the emails use this language. |
| Send Invitation Email | boolean | no | `false` | Whether alfaview emails the link to the guest. Choose false when your own email tool sends the link. When you test this operation, set this to false or map your own email address, and delete the test link afterwards with Guest Link > Delete. |
| Additional Fields > Allow Dial-In | boolean | no | `false` | Whether the guest can also join by phone. Needs dial-in in your alfaview plan. |
| Additional Fields > Origin | text | no | empty | Where the link comes from, for example Webinar 2026-10-07. Guest Link > Get Many, Guest Link > Find or Create and New Attendance Report can filter by it. At most 256 characters. |
| Additional Fields > Permission Group Name or ID | list from alfaview | no | empty | Choose from the list, or specify an ID using an [expression](https://docs.n8n.io/code/expressions/). Leave empty to use the group named Guest. For large webinars, choose a spectator group. |
| Additional Fields > Time Zone | text | no | empty | Use the time zone of the event, for example Europe/Berlin. Valid From and Valid Until without an offset are read in it, and alfaview's email shows times in it. To show each guest their own time zone in the email, give Valid From and Valid Until with an offset. Leave empty to use the time zone of the workflow (workflow Settings > Timezone). |
| Additional Fields > Valid From | date and time | no | empty | Set both Valid From and Valid Until to include this guest in New Attendance Report. Guests with the same Valid From and Valid Until form one report. Empty means no start limit. |
| Additional Fields > Valid Until | date and time | no | empty | Set both Valid From and Valid Until to include this guest in New Attendance Report. Empty means no end limit. A time in the past is rejected. |

### Delete

Delete a guest link. The guest can no longer join with it.

In a meeting room, only the meeting's creator can delete its guest links, and alfaview always emails the guest that the link was revoked. A link that alfaview cannot find fails the operation.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | The room of the link. The list of the link field shows the links of this room. If you map the link ID, map the Room ID from the same node. |
| Guest Link | From List or By ID | yes | empty |  |

### Delete Expired

Delete the guest links of a room whose validity ended some time ago.

Run this on a schedule, for example daily with the Schedule Trigger. Operations and triggers that read guest links read every link of a room, so old links make them slow. Links without Valid Until are never deleted.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | Meeting rooms are not supported, because alfaview emails every guest whose link is deleted there. |
| Expired at Least (Hours) | number, 1 to 8760 | no | `48` | Only links whose Valid Until is at least this many hours ago. New Attendance Report and Attendance > Get for Guest Link need the links, so keep 48 or more unless the report has already run. |
| Origin Contains | text | no | empty | Only links whose origin contains this text, for example Webinar. Case does not matter. |

### Find or Create

Find a guest link by email address and origin in a room, or create one.

Finds a guest link of this email address with exactly this origin in the room, or creates one. A retry of the execution then finds the link of the first run instead of creating a second one. Expired links are not found. In a meeting room, only the meeting's creator can create guest links. That is the alfaview user who owns the API key of this credential.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | You can also map a meeting ID. |
| Email Address | text | yes | empty |  |
| Display Name | text | yes | empty | The guest's name in the room. |
| Language | English or German | yes | German | The join page and the emails use this language. |
| Origin | text | yes | empty | Where the link comes from, for example Webinar 2026-10-07. Only a link with exactly this origin is found, and a new link gets it, so links of different events stay apart. At most 256 characters. |
| Send Invitation Email | boolean | no | `false` | Whether alfaview emails the link to the guest. Choose false when your own email tool sends the link. When you test this operation, set this to false or map your own email address, and delete the test link afterwards with Guest Link > Delete. |
| Additional Fields > Allow Dial-In | boolean | no | `false` | Whether the guest can also join by phone. Needs dial-in in your alfaview plan. |
| Additional Fields > Permission Group Name or ID | list from alfaview | no | empty | Choose from the list, or specify an ID using an [expression](https://docs.n8n.io/code/expressions/). Leave empty to use the group named Guest. For large webinars, choose a spectator group. |
| Additional Fields > Time Zone | text | no | empty | Use the time zone of the event, for example Europe/Berlin. Valid From and Valid Until without an offset are read in it, and alfaview's email shows times in it. To show each guest their own time zone in the email, give Valid From and Valid Until with an offset. Leave empty to use the time zone of the workflow (workflow Settings > Timezone). |
| Additional Fields > Valid From | date and time | no | empty | Set both Valid From and Valid Until to include this guest in New Attendance Report. Guests with the same Valid From and Valid Until form one report. Empty means no start limit. |
| Additional Fields > Valid Until | date and time | no | empty | Set both Valid From and Valid Until to include this guest in New Attendance Report. Empty means no end limit. A time in the past is rejected. |

### Get

Get a guest link with its join URL.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | The room of the link. The list of the link field shows the links of this room. If you map the link ID, map the Room ID from the same node. |
| Guest Link | From List or By ID | yes | empty |  |

### Get Many

Retrieve a list of guest links.

This operation reads every guest link of the room. It stays fast while the room holds fewer than 500 links. Use Guest Link > Delete Expired to keep it that way.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | no | empty | Leave empty to search all rooms. That needs the user permissions List Rooms and Room Admin. |
| Return All | boolean | no | `false` | Whether to return all results or only up to a given limit. |
| Limit | number, at least 1 | no | `50` | Max number of results to return. Shown when Return All is `false`. |
| Filters > Email Address | text | no | empty | Only links of this email address. Case does not matter. |
| Filters > Include Expired Links | boolean | no | `false` | Whether links whose Valid Until has passed are found too. |
| Filters > Origin | text | no | empty | Only links with exactly this origin, for example Webinar 2026-10-07. |

### Update

Change a guest link, for example its validity after a reschedule.

Fields that you do not add stay unchanged. The join URL stays the same.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | The room of the link. The list of the link field shows the links of this room. If you map the link ID, map the Room ID from the same node. |
| Guest Link | From List or By ID | yes | empty |  |
| Send Update Email | boolean | no | `false` | Whether alfaview emails the link to the guest every time this operation runs with a field set, even when the values did not change. |
| Update Fields > Allow Dial-In | boolean | no | `false` | Whether the guest can also join by phone. Needs dial-in in your alfaview plan. |
| Update Fields > Display Name | text | no | empty |  |
| Update Fields > Email Address | text | no | empty |  |
| Update Fields > Language | English or German | no | German | The join page and the emails use this language. |
| Update Fields > Permission Group Name or ID | list from alfaview | no | empty | Choose from the list, or specify an ID using an [expression](https://docs.n8n.io/code/expressions/). |
| Update Fields > Valid From | date and time | no | empty |  |
| Update Fields > Valid Until | date and time | no | empty |  |
| Options > Time Zone | text | no | empty | Use the time zone of the event, for example Europe/Berlin. Valid From and Valid Until without an offset are read in it, and alfaview's email shows times in it. To show each guest their own time zone in the email, give Valid From and Valid Until with an offset. Leave empty to use the time zone of the workflow (workflow Settings > Timezone). |

## Language Setting

### Update

Change the transcription and translation settings of a room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty |  |
| Update Fields > Default Spoken Language Name or ID | list from alfaview | no | empty | Choose from the list, or specify an ID using an [expression](https://docs.n8n.io/code/expressions/). The language that people speak in this room. |
| Update Fields > Enable Transcription | boolean | no | `false` | Whether transcription is available in this room, so that it can be started in alfaview. While it runs, alfaview sends what people say to its transcription service, writes it down and translates it into the translation languages. It can cost extra and needs transcription in your alfaview plan: tell the participants. When false, transcription stops and is not available. Needs the user permission Room Admin. |
| Update Fields > Remove All Translation Languages | boolean | no | `false` | Whether the room gets no translation languages. Leave Translation Languages empty then. |
| Update Fields > Transcription Type | Digital Interpreter or Simple Transcription | no | Simple Transcription | With Digital Interpreter, each participant can choose the language they speak. With Simple Transcription, the room uses Default Spoken Language. |
| Update Fields > Translation Language Names or IDs | one or more of a list from alfaview | no | empty | Choose from the list, or specify IDs using an [expression](https://docs.n8n.io/code/expressions/). Each language is translated all the time while transcription runs, also when nobody reads it. Not every spoken language can be translated into every language: this operation refuses pairs that alfaview does not offer. Your alfaview plan limits the number of languages. The list replaces the current list. |

## Meeting

### Cancel

Cancel a meeting.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Meeting | From List or By ID | yes | empty |  |
| Notify Invitees | boolean | no | `false` | Whether alfaview emails the creator and all invitees. |
| Allow Externally Managed Meeting | boolean | no | `false` | Whether the step also cancels a recurring meeting that another system manages, such as an alfaview add-in of a calendar program. That system can overwrite the change. |
| Additional Fields > Reason | text | no | empty | Plain text. HTML is not allowed. |

### Create

Schedule a meeting.

The meeting belongs to the user of this credential and does not show up for other users, for example your advisors. alfaview adds four group links (moderator, participant, guest, spectator). For appointments in an advisor's own room, use Guest Link > Create instead.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Title | text | yes | empty |  |
| Start | date and time | yes | empty |  |
| End | date and time | yes | empty | At most 24 hours after the start. |
| Enable Waiting Room | boolean | no | `false` | Whether participants wait until a moderator lets them in. |
| Additional Fields > Agenda | text | no | empty | Plain text. HTML is not allowed. |
| Additional Fields > Early Access (Minutes) | number, 0 to 30 | no | `0` | People without moderator or administrator permissions can join this many minutes early, 0 to 30. Moderators and administrators can always join 30 minutes early. |
| Additional Fields > Ends After (Occurrences) | number, at least 1 | no | `1` | The number of occurrences. Leave it and Until empty for a series without an end. |
| Additional Fields > Every | number, at least 1 | no | `1` | Repeat every this many days, weeks, months or years. Default 1. |
| Additional Fields > Passcode Required | boolean | no | `false` | Whether everyone who joins must enter the passcode of the meeting. |
| Additional Fields > Recurrence Rule | text | no | empty | An RFC 5545 rule, such as FREQ=WEEKLY;BYDAY=MO,WE. It overrides Repeat, Every, Ends After and Until. |
| Additional Fields > Repeat | Daily, Weekly, Monthly or Yearly | no | Weekly | Leave empty for a single meeting. Weekly repeats on the weekday of Start, and Monthly on its day of the month, in the meeting's time zone. |
| Additional Fields > Time Zone | text | no | empty | Set this to the time zone of Start and End, for example Europe/Berlin. Start and End without an offset are read in it, and alfaview shows the meeting times to invitees in it. Leave empty to use the time zone of the workflow (workflow Settings > Timezone). |
| Additional Fields > Until | date and time | no | empty | The last day on which an occurrence starts. Not together with Ends After. |
| Additional Fields > Waiting Room Welcome Note | text | no | empty | Shown to people in the waiting room. |

### Get

Get a meeting with its join URLs.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Meeting | From List or By ID | yes | empty |  |

### Get Many

Retrieve a list of meetings.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Return All | boolean | no | `false` | Whether to return all results or only up to a given limit. |
| Limit | number, at least 1 | no | `50` | Max number of results to return. Shown when Return All is `false`. |
| Filters > From | date and time | no | empty | Matches meetings that end at or after this time. |
| Filters > Include Canceled Meetings | boolean | no | `false` | Whether canceled meetings are found too. |
| Filters > Include Every Occurrence | boolean | no | `false` | Whether each occurrence of a recurring meeting is found. Off: a recurring meeting is found once, with its ongoing or next occurrence. |
| Filters > Title | text | no | empty | Matches titles that contain this text. Case does not matter. |
| Filters > To | date and time | no | empty | Matches meetings that start at or before this time. |

### Update

Change the title, time or agenda of a meeting.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Meeting | From List or By ID | yes | empty |  |
| Allow Externally Managed Meeting | boolean | no | `false` | Whether the step also changes a recurring meeting that another system manages, such as an alfaview add-in of a calendar program. That system can overwrite the change. |
| Update Fields > Agenda | text | no | empty | Plain text. HTML is not allowed. |
| Update Fields > Early Access (Minutes) | number, 0 to 30 | no | `0` | People without moderator or administrator permissions can join this many minutes early, 0 to 30. Moderators and administrators can always join 30 minutes early. |
| Update Fields > End | date and time | no | empty | At most 24 hours after the start. |
| Update Fields > Ends After (Occurrences) | number, at least 1 | no | `1` | The number of occurrences. Leave it and Until empty for a series without an end. |
| Update Fields > Every | number, at least 1 | no | `1` | Repeat every this many days, weeks, months or years. Default 1. |
| Update Fields > Recurrence Rule | text | no | empty | An RFC 5545 rule, such as FREQ=WEEKLY;BYDAY=MO,WE. It overrides Repeat, Every, Ends After and Until. |
| Update Fields > Repeat | Daily, Weekly, Monthly or Yearly | no | Weekly | Leave empty for a single meeting. Weekly repeats on the weekday of Start, and Monthly on its day of the month, in the meeting's time zone. A recurring meeting cannot stop repeating. |
| Update Fields > Start | date and time | no | empty |  |
| Update Fields > Time Zone | text | no | empty | Set this to the time zone of Start and End, for example Europe/Berlin. Start and End without an offset are read in it, and alfaview shows the meeting times to invitees in it. Without it, the meeting keeps its time zone, and Start and End are read in the time zone of the workflow (workflow Settings > Timezone). |
| Update Fields > Title | text | no | empty |  |
| Update Fields > Until | date and time | no | empty | The last day on which an occurrence starts. Not together with Ends After. |

## Participant

### Get Many

Retrieve a list of participants.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | For a meeting, this works only when the API key's user created it. |
| Return All | boolean | no | `false` | Whether to return all results or only up to a given limit. |
| Limit | number, at least 1 | no | `50` | Max number of results to return. Shown when Return All is `false`. |
| Filters > Email Address | text | no | empty | Only the guest whose guest link has this email address. Case does not matter. |
| Filters > Location | In the Room or In the Waiting Room | no | In the Waiting Room | Where the people are. Without this filter, both places. |

## Passcode

### Get

Get the current passcode of a room.

The passcode is a credential: it appears in the execution data of every run. Use it only in nodes that send it to the people who need it. When the room requires a passcode, everyone who joins must enter it, also guests with a personal guest link. Such guests can join only if a node sends them the passcode: the emails from Guest Link > Create may not contain it. Finds nothing when the room has no passcode yet. Passcode > Regenerate makes one.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty |  |

### Regenerate

Generate a new passcode for a room. The old passcode stops working.

The passcode is a credential: it appears in the execution data of every run. Use it only in nodes that send it to the people who need it. When the room requires a passcode, everyone who joins must enter it, also guests with a personal guest link. Such guests can join only if a node sends them the passcode: the emails from Guest Link > Create may not contain it. The old passcode stops working at once, also in invitations that you already sent. A retry of this execution makes another new passcode. alfaview asks for the passcode only when Passcode Required is on (Room > Update).

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty |  |

## Room

### Create

Create a room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room Name | text | yes | empty |  |
| Room or Department | Department or Room | yes | Room | Departments hold rooms and cannot be joined. |
| Enable Waiting Room | boolean | no | `false` | Whether participants wait until a moderator lets them in. Departments cannot have a waiting room. |
| Parent Department | From List or By ID | no | empty |  |
| Additional Fields > Active Participants Quota | number, at least 0 | no | `0` | Set all three quota fields or none, or choose Plan Room Type. alfaview checks them against the company plan. |
| Additional Fields > Passcode Required | boolean | no | `false` | Whether everyone who joins must enter the passcode of the room. |
| Additional Fields > Plan Room Type Name or ID | list from alfaview | no | empty | Choose from the list, or specify an ID using an [expression](https://docs.n8n.io/code/expressions/). Fills Active Participants Quota and Spectator Quota with the limits of this room type of your alfaview plan. Leave Video Tiles per Page empty. When this room type has no free place, alfaview counts the room against a larger room type that has one, or refuses the room when none has one. |
| Additional Fields > Spectator Quota | number, at least 0 | no | `0` |  |
| Additional Fields > Video Tiles per Page | number, at least 0 | no | `0` |  |
| Additional Fields > Waiting Room Welcome Note | text | no | empty | Shown to people in the waiting room. |

### Delete

Delete a room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | Deleting a room cannot be undone. |

### Get

Get a room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty |  |

### Get Many

Retrieve a list of rooms.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Return All | boolean | no | `false` | Whether to return all results or only up to a given limit. |
| Limit | number, at least 1 | no | `50` | Max number of results to return. Shown when Return All is `false`. |
| Filters > Room Name | text | no | empty | Rooms with exactly this name come first, then rooms whose name contains it. Case does not matter. |
| Filters > Room or Department | Department or Room | no | Room | Departments hold rooms and cannot be joined. |

### Update

Update the name, waiting room or passcode setting of a room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty |  |
| Update Fields > Enable Waiting Room | boolean | no | `false` | Whether participants wait until a moderator lets them in. Departments cannot have a waiting room. |
| Update Fields > Passcode Required | boolean | no | `false` | Whether everyone who joins must enter the passcode of the room. |
| Update Fields > Room Name | text | no | empty |  |
| Update Fields > Waiting Room Welcome Note | text | no | empty | Shown to people in the waiting room. |

## Room Feature

### Reset

Set every feature of a room back to the default.

Every feature loses the room's own setting and goes back to Default.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty |  |

### Update

Turn room features on or off.

Fields that you do not add stay unchanged. Default removes the room's own setting.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty |  |
| Update Fields > 16:9 Videos | Default, Off or On | no | Default |  |
| Update Fields > Allow Copying the Participant List | Default, Off or On | no | Default |  |
| Update Fields > Centered Video Grid | Default, Off or On | no | Default |  |
| Update Fields > Disable Join and Leave Notifications | Default, Off or On | no | Default |  |
| Update Fields > Disable Mini Window | Default, Off or On | no | Default |  |
| Update Fields > Exam Screen Sharing | Default, Off or On | no | Default |  |
| Update Fields > Hide Browser Join Button | Default, Off or On | no | Default |  |
| Update Fields > Live Streaming | Default, Off or On | no | Default |  |
| Update Fields > Local Recording | Default, Off or On | no | Default |  |
| Update Fields > Prevent Turning the Camera Off | Default, Off or On | no | Default |  |
| Update Fields > Raise Hands | Default, Off or On | no | Default |  |
| Update Fields > Show Raised Hands Only to Moderators | Default, Off or On | no | Default |  |
| Update Fields > Show Screen Shares Only to Moderators | Default, Off or On | no | Default |  |
| Update Fields > Sort Video Grid Alphabetically | Default, Off or On | no | Default |  |

## Room Permission

### Add

Give a user permissions in a room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty |  |
| User | From List or By ID | yes | empty |  |
| Permission Group Name or ID | list from alfaview | yes | empty | Choose from the list, or specify an ID using an [expression](https://docs.n8n.io/code/expressions/). The user gets this group's permissions. The permissions below override single ones. |
| Permissions > Admin | boolean | no | `false` | Whether the user is an admin of the room. |
| Permissions > Change Permissions of Others | boolean | no | `false` | Whether the user can change the permissions of other users. |
| Permissions > Chat | boolean | no | `false` | Whether the user can chat. |
| Permissions > Join | boolean | no | `false` | Whether the user can join the room. |
| Permissions > Mark VIP | boolean | no | `false` | Whether the user can mark other users as VIP. |
| Permissions > Share Screen | boolean | no | `false` | Whether the user can share the screen. |
| Permissions > Speak | boolean | no | `false` | Whether the user can speak. |
| Permissions > Upload Files | boolean | no | `false` | Whether the user can upload files. |
| Permissions > Video | boolean | no | `false` | Whether the user can send video. |

### Remove

Remove a user's permissions from a room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty |  |
| User | From List or By ID | yes | empty |  |

### Update

Change a user's permissions in a room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty |  |
| User | From List or By ID | yes | empty |  |
| Update Fields > Admin | boolean | no | `false` | Whether the user is an admin of the room. |
| Update Fields > Change Permissions of Others | boolean | no | `false` | Whether the user can change the permissions of other users. |
| Update Fields > Chat | boolean | no | `false` | Whether the user can chat. |
| Update Fields > Join | boolean | no | `false` | Whether the user can join the room. |
| Update Fields > Mark VIP | boolean | no | `false` | Whether the user can mark other users as VIP. |
| Update Fields > Share Screen | boolean | no | `false` | Whether the user can share the screen. |
| Update Fields > Speak | boolean | no | `false` | Whether the user can speak. |
| Update Fields > Upload Files | boolean | no | `false` | Whether the user can upload files. |
| Update Fields > Video | boolean | no | `false` | Whether the user can send video. |

## User

### Delete

Delete a user from the company.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| User | From List or By ID | yes | empty | The user loses all access. Access can last up to one hour after deletion. This cannot be undone. |

### Get Many

Retrieve a list of users.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Return All | boolean | no | `false` | Whether to return all results or only up to a given limit. |
| Limit | number, at least 1 | no | `50` | Max number of results to return. Shown when Return All is `false`. |
| Filters > Email Address | text | no | empty | Only the user with this email address. |

### Invite

Invite a person to the company as a user.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Email Address | text | yes | empty | The address that gets the invitation from alfaview. |
| First Name | text | yes | empty |  |
| Last Name | text | yes | empty |  |
| Additional Fields > Language | English or German | no | German | The user's language in alfaview. |
| Additional Fields > Title | text | no | empty | Shown before the name, for example Dr. or Prof. |
| User Permissions > Create Rooms | boolean | no | `false` | Whether the user can create rooms. |
| User Permissions > List Rooms | boolean | no | `false` | Whether the user can see all rooms of the company. |
| User Permissions > List Users | boolean | no | `false` | Whether the user can see all users of the company. |
| User Permissions > Manage Company | boolean | no | `false` | Whether the user can change the company settings. This includes User Admin, Room Admin and Show User Names. |
| User Permissions > Room Admin | boolean | no | `false` | Whether the user can create, change and delete every room. This includes List Rooms and Create Rooms. |
| User Permissions > Show User Names | boolean | no | `false` | Whether the user sees the names of all users in the rooms they can access. |
| User Permissions > User Admin | boolean | no | `false` | Whether the user can add, change and delete other users. This includes List Users. |

## Trigger events

The alfaview Trigger polls alfaview, because alfaview has no webhooks for customers. The field Poll Times, which n8n adds to each trigger, sets when the trigger polls (every minute by default).

- When you turn on a workflow for the first time, the first poll records each item that exists and emits nothing. So the rooms, links and users that exist do not start the workflow.
- Each later poll emits the items that no earlier poll saw, one n8n item for each result, the oldest first. The trigger keeps the IDs that it saw in the static data of the workflow.
- A change of the event or of the credential starts again with a first poll. A change of the Company ID of the credential does the same. So does a change of a field that selects the items: Room, Origin Contains, Room or Department, Attendees and Participants. A change of Minimum Minutes to Count as Attended does not.
- Fetch Test Event shows up to 3 sample items, seen or not. A manual run does not read or save the seen IDs, so it does not change what the active workflow emits.
- New Attendance Report emits one report for each room and validity period. New Attendee in Room reads the attendance of the last 24 hours, and it emits a person without a guest link once each day, by the day in UTC.
- A visit of the participant events starts when a person connects. A new connection within 2 minutes and the admission from the waiting room keep the visit. A later visit triggers again.

### New Attendance Report

Triggers when guest links that share a validity period have expired, with the attendance of each guest.

Only guest links with both Valid From and Valid Until are reported. Guests with the same Valid From and Valid Until form one report. A report arrives 30 minutes after Valid Until, for events that ended in the last 48 hours. Turn this workflow on before the event ends: an event that ended earlier never triggers. People who joined with a group link are not part of the report.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | no | empty | Leave empty to watch all rooms. That needs the user permissions List Rooms and Room Admin. |
| Origin Contains | text | no | empty | Only guest links whose origin contains this text, for example the webinar name. Case does not matter. |
| Minimum Minutes to Count as Attended | number, at least 0 | no | `0` | 0 counts every connection, including time in the waiting room. For webinars, 10 is a good start. |

### New Attendee in Room

Triggers when the attendance history shows someone in a room, once per guest link or per day.

A guest link triggers when this trigger first sees its guest in the room: also while the guest is still connected, and also when the guest only waited in the waiting room. Minutes count only up to that moment. A later visit with the same link does not trigger again, unless this trigger has not seen the guest for more than 40 days. With Everyone, other people trigger once per day. Attendance can take a minute to show up. For final minutes, use Attendance > Get for Guest Link. To be told while someone waits, use New Participant in Waiting Room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | To watch a meeting, choose By ID and enter the meeting ID from Meeting > Create or Meeting > Get Many. This works only for meetings that the API key's user created. |
| Attendees | People with a Guest Link or Everyone | no | People with a Guest Link | Everyone also includes users of your company and people who joined with a group link. |

### New Group Link

Triggers when a group link is created.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | no | empty | Leave empty to watch all rooms. That needs the user permissions List Rooms and Room Admin. |
| Origin Contains | text | no | empty | Only group links whose origin contains this text, for example n8n. Case does not matter. |

### New Guest Link

Triggers when a guest link is created.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | no | empty | Leave empty to watch all rooms. That needs the user permissions List Rooms and Room Admin. |
| Origin Contains | text | no | empty | Only guest links whose origin contains this text, for example Booking bridge. Case does not matter. |

### New Meeting

Triggers when a meeting is scheduled with the credential's account.

Only meetings of the alfaview user who owns the API key trigger this, for example meetings from Meeting > Create. Meetings that other users schedule do not. Each meeting triggers once. A recurring meeting triggers once, for the whole series. A series whose first occurrence starts more than 97 days after its creation does not trigger. A meeting that is canceled before this trigger sees it still triggers, with the State canceled.

This event has no fields.

### New Participant in Room

Triggers when someone is in a room, not in its waiting room, once per visit. Checks who is connected now.

Triggers once per visit for each person in the room, when this trigger first sees the person there. People in the waiting room trigger when they are let in. n8n checks at the Poll Times of this trigger (every minute by default), so a short visit can be missed. The API key's user needs the room permission Join in this room, and the user permission Room Admin or the room permission Admin in this room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | To watch a meeting, choose By ID and enter the meeting ID from Meeting > Create or Meeting > Get Many. This works only for meetings that the API key's user created. |
| Participants | People with a Guest Link, Guests or Everyone | no | Guests | People with a Guest Link: only guests whose guest link belongs to this room, for example booked clients. Guests: also people who joined with a group link or another guest link. Everyone: also users of your company. |

### New Participant in Waiting Room

Triggers when someone waits in the waiting room of a room, once per visit.

Triggers once per visit for each person in the waiting room of the room. The room needs Enable Waiting Room (Room > Update, or in alfaview). n8n checks at the Poll Times of this trigger (every minute by default). A message can arrive up to two checks after the person starts waiting, and a person who is let in before a check can be missed. A person who leaves and comes back more than 2 minutes later triggers again. The API key's user needs the room permission Join in this room, and the user permission Room Admin or the room permission Admin in this room.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room | From List or By ID | yes | empty | To watch a meeting, choose By ID and enter the meeting ID from Meeting > Create or Meeting > Get Many. This works only for meetings that the API key's user created. |
| Participants | People with a Guest Link, Guests or Everyone | no | Everyone | People with a Guest Link: only guests whose guest link belongs to this room, for example booked clients. Guests: also people who joined with a group link or another guest link. Everyone: also users of your company. |

### New Room

Triggers when a room is created.

| Field | Type | Required | Default | Description |
| --- | --- | --- | --- | --- |
| Room or Department | Department or Room | no | Room | Departments hold rooms and cannot be joined. |

### New User

Triggers when a user is added to the company.

A user triggers this once alfaview lists them. An invited user can take a few minutes to appear.

This event has no fields.
