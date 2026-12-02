# Build common workflows

Build five workflows for webinars, waiting rooms, cleanups and statistics from the alfaview nodes
and the nodes of n8n.

## Before you start

- The package in your n8n ([Install the package](installation.md)).
- A credential **Alfaview API** whose alfaview user has the permissions of each operation
  ([The alfaview user and its permissions](configuration.md#the-alfaview-user-and-its-permissions)).

## Send one guest link to each registrant of a webinar

Each registrant gets one guest link and one invitation.

1. Start the workflow with the trigger of your form or your CRM.
2. Add the node **alfaview** with Guest Link > Find or Create. Choose the room of the webinar, and
   map the email address and the name of the registrant.
3. Set Origin to the name of the webinar, and turn on Send Invitation Email.

A second run for the same person finds the link and sends no second email.

## Tag the attendees of a webinar

Each guest of the webinar gets a tag in your CRM: attended or no-show.

1. Start the workflow with the **alfaview Trigger** and the event New Attendance Report. Set
   Origin Contains to the name of the webinar.
2. Add the Split Out node on `guests`.
3. Add the node of your CRM. Map `emailAddress` to find the contact of each guest, and map
   `status` to the tag: `attended` or `no_show`. To handle the two groups apart, add an If node on
   `attended` first.

Each report brings the guests who attended and the no-shows, ready for your CRM. This workflow
needs a credential with Personal data set to Include, the default
([Personal data](data-protection.md#personal-data)).

## Delete expired guest links every day

Once a day, the workflow deletes the expired guest links of each busy room.

1. Start the workflow with a Schedule Trigger once a day.
2. Add the node **alfaview** with Guest Link > Delete Expired for each busy room.

Each search of guest links and each event then reads fewer links
([Lists of guest links](limits.md#lists-of-guest-links)).

## Tell an advisor that a client waits

A client waits in the waiting room, and the advisor gets a message.

1. Start the workflow with the **alfaview Trigger** and the event New Participant in Waiting Room.
   Choose the room of the advisor.
2. Add a chat node or an email node that writes to the advisor.

## Get the usage of your company each week

Each week, the alfaview usage of your company arrives in your workflow.

1. Start the workflow with a Schedule Trigger once a week.
2. Add the node **alfaview** with Company > Get Statistics for the last 7 days. For example, set
   From to `{{ $now.minus({ days: 7 }) }}` and To to `{{ $now }}`.
3. Add the Split Out node on `periods`. It makes one item for each period.

Company > Get Statistics needs a credential of its own
([The alfaview user and its permissions](configuration.md#the-alfaview-user-and-its-permissions)).

## Check the result

A run by hand works on real data: the first workflow creates guest links and can email the
registrants, and the cleanup deletes expired links. For a test, map your own email address or turn off
Send Invitation Email, and delete the test link with Guest Link > Delete afterwards.

Run the workflow once by hand, and open the output of each node. For an event of the
**alfaview Trigger**, Fetch Test Event shows up to 3 sample items. A manual run does not change
what the active workflow emits.

## Next steps

- [Operations and trigger events](operations.md): the fields of each operation and each event.
- [Limits](limits.md): the limits of the guest links, the attendance and the triggers.
- [Data protection](data-protection.md): what the outputs hold, and the option Personal data.
