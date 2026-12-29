<script lang="ts">
	import { CONTACT_EMAIL, CONTACT_SITE, LEGAL_LAST_UPDATED_EN } from '$lib/legal/meta';
</script>

<!-- English translation. If there is any discrepancy, the Japanese version prevails. -->
<h1>Privacy Policy</h1>
<p class="updated">Last updated: {LEGAL_LAST_UPDATED_EN}</p>

<p>This Privacy Policy (the "Policy") describes how Nagi (the "Service") handles information.</p>
<div class="summary">
	<h2>The short version</h2>
	<ul>
		<li>
			<strong>The Nagi app never receives your password.</strong> If you create your account on Nagi’s
			server, that server stores your email address and the information needed to log you in.
		</li>
		<li>
			<strong>No advertising.</strong> We use cookie-free Umami to collect anonymous traffic statistics
			for service improvements.
		</li>
		<li>
			Your PDS holds the authoritative copy of your posts. Nagi keeps
			<strong>a copy for display and search</strong>.
			<strong>"Kossori" (quiet) posts are the exception: Nagi holds the only copy.</strong>
		</li>
		<li>
			<strong>AI writing is done by a model running on the operator's home server.</strong> Your
			post text and images are never sent to an outside AI provider to generate that writing. Only
			when current facts must be checked do we send
			<strong>queries about the research subject</strong> to external search engines. The operator's server
			fetches shared links directly.
		</li>
		<li>
			<strong>You can delete all of your Nagi data from Settings at any time.</strong> To delete an account
			on Nagi’s server, please contact us.
		</li>
	</ul>
</div>

<nav class="toc">
	<h2>Contents</h2>
	<ol>
		<li><a href="#p1">Terms used here</a></li>
		<li><a href="#p2">What we store on our servers</a></li>
		<li><a href="#p3">What we do not collect</a></li>
		<li><a href="#p4">How we use information</a></li>
		<li><a href="#p5">AI features and what leaves the Service</a></li>
		<li><a href="#p6">Where data goes outside the Service</a></li>
		<li><a href="#p7">What is stored on your device</a></li>
		<li><a href="#p8">How public your data is</a></li>
		<li><a href="#p9">Retention and deletion</a></li>
		<li><a href="#p10">Age verification</a></li>
		<li><a href="#p11">Changes to this Policy</a></li>
		<li><a href="#p12">Contact</a></li>
		<li><a href="#p13">Governing language</a></li>
	</ol>
</nav>

<h2 id="p1">1. Terms used here</h2>
<p>
	The Service is an AppView running on the AT Protocol.
	<strong>
		The authoritative copy of your posts lives in your own PDS; the Service keeps a copy for display
		and search, plus data derived from it.
	</strong>
	"Kossori" (quiet) posts and diaries are the exception:
	<strong>their only copy lives on the Service's servers</strong> (putting them in a PDS would make them
	readable by anyone). This Policy sets out which information is stored where.
</p>
<ul>
	<li>
		<strong>PDS</strong>: Where your account and records live on the AT Protocol — a provider you
		chose, or a server you run yourself. If you choose “Nagi” when you sign up, it is a server run
		by the operator of the Service (“Nagi’s server”).
	</li>
	<li>
		<strong>Our servers</strong>: The servers the operator runs to provide timelines and search (the
		AppView and Bot-tan's server).
	</li>
	<li><strong>Bot-tan</strong>: The AI-powered character that responds on the Service.</li>
</ul>

<h2 id="p2">2. What we store on our servers</h2>
<p>
	Your PDS holds the authoritative copy of your posts. This section lists what
	<strong>we keep on our own servers</strong> in addition to that.
</p>
<ul>
	<li>
		<strong>Post text and link cards.</strong> A copy, used to render timelines and to search. We do not
		store the attached images themselves — we fetch them from your PDS and relay them each time they are
		displayed.
	</li>
	<li>
		<strong
			>Reactions, profile, custom emoji, and channels created with the retired channel feature.</strong
		>
		Also copies. The authoritative copy of a reaction is in the private area of your PDS (see below) if
		you chose your own PDS under “Data storage” and added the reaction after moving; otherwise it is a
		public record in your PDS. We keep channels so that past posts can be shown under the channel name
		as a hashtag.
	</li>
	<li>
		<strong>The text of "Kossori" posts, and of the diaries Bot-tan writes.</strong>
		These are not copies but the <strong>only</strong> copy. They are visible to no one but you and Bot-tan.
		Putting them in a PDS would make them readable by anyone, so we keep them only on our servers — the
		same reasoning as for mute settings and your Home list when your data storage is Nagi. In exchange,
		they are lost if the Service shuts down and cannot be taken to another app. Kossori posts made before
		18 August 2026 also remain in your PDS, as the design at the time required. Diaries written before
		they became private to you were in Bot-tan's PDS; we have moved them to our servers and deleted them
		from the PDS.
	</li>
	<li><strong>Your DID, handle, and PDS URL.</strong></li>
	<li>
		<strong>Your registration record.</strong> Your DID, when you registered, the version (last updated
		date) of the Terms of Service and Privacy Policy you agreed to, and the URI of your Nagi profile record.
		We record it when you sign in to Nagi. We only index and show posts and other records from accounts
		that have this record; if an account without it writes Nagi-format records to its PDS, Nagi does not
		show them.
	</li>
	<li>
		<strong>Semantic vectors.</strong> Derived from your posts and profile, used to power search.
	</li>
	<li>
		<strong>Text generated by Bot-tan.</strong> Replies to you, your analysis, diaries, card comments,
		and Bot-tan Radio song selections and DJ comments.
	</li>
	<li><strong>Your conversation history with Bot-tan.</strong></li>
	<li><strong>Notifications and read state.</strong></li>
	<li>
		<strong>Push notification destinations.</strong> The endpoint URL and encryption keys, stored only
		if you enable notifications. If you turn on push for Bluesky notifications, we also store which kinds
		you want to receive. We do not store Bluesky posts or other people's display names.
	</li>
	<li>
		<strong>Data storage, and where your private data lives.</strong> Mute settings, your Home list, bookmarks
		and folders, drafts, language, moderation, and notification settings, the diary day boundary you chose,
		favorite emoji and tags, and feed tabs are stored only on our servers at first. If you move them to
		your own PDS under “Data storage” in Settings, their authoritative copy is kept in a private area
		(a space) of your PDS, and reactions you add after moving are stored there too. Our servers keep a
		copy imported from there to display them and send notifications. The private area is not a public
		record in your PDS; only you and apps you allow (such as Nagi) can read it. It is not encrypted, however,
		and the operator of your PDS can read its contents. If you switch back to Nagi, later changes are
		saved on our servers and the data in your PDS stays there. We record which storage you chose on our
		servers.
	</li>
	<li>
		<strong>Mute settings.</strong> Visible only to you. Public records in a PDS are readable by anyone,
		which would make public who you have muted, so when your data storage is Nagi we keep these only on
		our servers (if you moved them to your own PDS, see above). Besides people and hashtags, you can mute
		custom emoji by choosing “Mute emoji” in the emoji menu or when reporting, and mute posts and reactions
		by choosing “Mute post” or “Mute reaction” when reporting.
	</li>
	<li>
		<strong>Your Home list.</strong> Visible only to you. So the people you add are not made public, it
		is never a public record in your PDS; when your data storage is Nagi, we keep it only on our servers
		(if you moved it to your own PDS, see above).
	</li>
	<li>
		<strong>Bookmarks and folders.</strong> We store only folder names and the URIs of bookmarked items
		and the last-used folder ID, visible only to you. When your data storage is Nagi, they are kept only
		on our servers; if you moved them to your own PDS, see above. They are never public records in your
		PDS, and we do not create a snapshot of the bookmarked content.
	</li>
	<li>
		<strong>Drafts and synced settings.</strong> We store draft text, blog titles and tags, mentions,
		Bluemoji, link URL/title/description, and quote URI, plus post and translation settings, visible only
		to you. When your data storage is Nagi, we store drafts without images on our servers and do not store
		images, link thumbnails, or other binary data. If you moved your data to your own PDS, drafts are
		kept in the private area of your PDS together with their images and link card thumbnails; the images
		themselves are not stored on our servers.
	</li>
	<li>
		<strong>Diary time (time zone and when your day ends).</strong> When you open Nagi, it sends your
		device's time zone name (for example, Europe/London). If you choose one in settings, we use that instead
		and stop sending your device's time zone. We use it only to split your diary and mood graph into the
		right days, and store it on our servers, visible only to you. We do not make it a public record in
		your PDS because it hints at where you live (if you chose the day boundary yourself and moved your
		data to your own PDS, that choice is kept in the private area described above). So that past diary
		dates do not shift, we also keep a record of each change and the day it took effect.
	</li>
	<li>
		<strong>Moods read from your Bluesky posts (only if you choose it).</strong> Only if you choose to
		build your mood graph under "Bring things over from Bluesky", our servers read your Bluesky posts
		from the last 90 days (up to 300) and read their mood with the operator's local AI model. The text
		is kept only until its mood is read and is not kept afterward; we keep only each post's URI, time,
		date, and mood value. They are used only to show your mood graph, not for Year in Review, diaries,
		or any other feature. Undoing it in settings deletes them, and stopping it partway keeps nothing read
		so far. Deleting a post on Bluesky does not remove its value until you undo. When you import your
		Bluesky follows into Home, your device reads the public follow records in your PDS, and only a check
		of whether each account uses Nagi is sent to our servers.
	</li>
	<li><strong>Translation cache and card collection records.</strong></li>
</ul>

<h3>What Nagi’s server stores</h3>
<p>
	If you choose “Nagi” when you sign up, Nagi’s server stores the following. We do not store it for
	people who log in with an account from another provider. Nagi’s server is located at the
	operator’s home.
</p>
<ul>
	<li>
		<strong>Your email address</strong>, to verify your account, help you get back in, and send
		security notices. We never use it for advertising.
	</li>
	<li>
		<strong>A value used to check your password.</strong> We store an irreversible form, not the password
		itself.
	</li>
	<li>
		<strong>The public key of your passkey.</strong> Your fingerprint or face data and the private key
		never leave your device.
	</li>
	<li>
		<strong>Login records:</strong> IP address, browser type and last use. We keep them to prevent unauthorized
		logins.
	</li>
	<li>
		<strong>Information from other services.</strong> If you sign up or log in with Google, Discord or
		GitHub, we store your ID number on that service, your name or username, your email address, and when
		you last logged in. We use these to confirm it is you and do not make them public. We never receive
		your password for that service, and we do not access your posts or contacts there.
	</li>
	<li>
		<strong>Your account keys, posts, profile and images.</strong> Account keys are stored encrypted.
		Anyone can retrieve public posts because of how the AT Protocol works.
	</li>
</ul>
<p>
	When you sign up, your account identifier, handle and server location are recorded in the AT
	Protocol’s public directory (plc.directory). These records are not fully erased even if you delete
	your account.
</p>
<p>
	As features are added, the information we handle may grow. We will announce significant changes as
	revisions to this Policy.
</p>

<h2 id="p3">3. What we do not collect</h2>
<ul>
	<li>
		<strong>Passwords</strong>: The Nagi app never receives them. If you signed up on Nagi’s server,
		that server receives your password when you sign up and log in, and stores only a value used to
		check it.
	</li>
	<li>
		<strong>Login tokens</strong>: Our servers do not receive them. When you log in, when your login
		is renewed, and when you log out, the app sends the URL of your authorization server to our
		server and receives a signature (valid for one minute) showing that the request comes from the
		Nagi app. The app then asks your authorization server directly to issue or revoke tokens, with
		that signature attached. We do not store the URL that is sent.
	</li>
	<li>
		<strong>Email addresses</strong>: We do not collect them unless you signed up on Nagi’s server.
	</li>
	<li><strong>Payment details, phone numbers, location</strong>: Not collected.</li>
	<li>
		<strong>Advertising identifiers or cookies</strong>: The Service carries no advertising, creates
		no advertising profiles, and does not track you across sites. It does not use cookies. See
		<a href="#p6">Section 6</a> for anonymous traffic analytics.
	</li>
	<li>
		<strong>IP addresses</strong>: Held briefly in memory to rate-limit excessive access, never
		written to our database. They do appear in our hosting provider's access records (<a href="#p6"
			>Section 6</a
		>). If you signed up on Nagi’s server, they are also kept as login records (<a href="#p2"
			>Section 2</a
		>).
	</li>
</ul>

<h2 id="p4">4. How we use information</h2>
<ul>
	<li>To provide the Service — timelines, profiles, hashtags, and search</li>
	<li>
		To provide AI features — Bot-tan's replies, automatic analysis, diaries, and card comments
	</li>
	<li>
		To choose songs from recent posts, including kossori posts, and provide your private Bot-tan
		Radio
	</li>
	<li>To deliver notifications</li>
	<li>
		To provide accounts on Nagi’s server: verifying sign-ups, logging you in, helping you get back
		in, and sending security notices
	</li>
	<li>To prevent abuse and excessive load</li>
	<li>
		To understand anonymous traffic and OAuth recovery trends, investigate faults, and improve the
		Service
	</li>
</ul>

<h2 id="p5">5. AI features and what leaves the Service</h2>
<p>
	The text produced by the Service's AI features is written by a
	<strong>local AI model that the operator runs at home</strong>. Bot-tan's replies, the automatic
	profile analysis, diaries, card comments, Bot-tan Radio DJ comments, and translations are all
	generated by that model.
</p>
<p>
	<strong>
		Your post text, attached images, profile, and conversation history with Bot-tan are never sent
		to an outside provider in order to generate them.
	</strong>
</p>
<h3>External search is used only to check current facts</h3>
<p>
	Only when current facts are needed — the weather, or whether a work or song actually exists — do
	we use external search engines through an operator-managed search system (SearXNG).
</p>
<p>
	For Bot-tan Radio, we research tie-ins, production stories, and collaborators using only the song
	and artist names. Showing a thumbnail and playing a video send access information from your device
	to YouTube.
</p>
<p>
	Radio tracks, DJ comments, and read state are stored only in the Service's AppView, not as PDS
	records. Past episodes remain until you delete your data or leave the Service and are visible only
	to you.
</p>
<h3>Information sent or fetched for external research</h3>
<ul>
	<li>
		The <strong>search queries</strong> assembled by the local AI model are sent to external search engines.
		They never contain the full post, your name, handle, DID, conversation history, or Bot-tan's system
		prompt.
	</li>
	<li>
		When a link you included in a post must be checked, <strong
			>the operator's server accesses that URL directly</strong
		>. The linked site receives access information from the operator's server, but not your DID or
		conversation history.
	</li>
</ul>
<p>
	The research comes back to the local AI model, which writes the final wording. The text and images
	of your posts themselves are never passed to a generative-AI provider.
</p>
<h3>What we send to OpenAI for automated moderation</h3>
<p>
	To keep this a place people can relax in, <strong
		>user-generated content that other people see</strong
	>
	is checked with the Moderation API (omni-moderation) provided by OpenAI, Inc. We send:
</p>
<ul>
	<li>Post text, image alt text, and link card titles and descriptions</li>
	<li>
		Profile display names and bios, channel names and descriptions, and custom emoji names and alt
		text
	</li>
	<li>News headlines and source names</li>
	<li>
		The <strong>URLs of the public images</strong> attached to the above (OpenAI fetches them through
		the Service)
	</li>
</ul>
<div class="callout">
	<p>
		<strong>"Kossori" posts are never sent to OpenAI.</strong> Neither are drafts, bookmarks, settings,
		or the diaries bot-tan writes.
	</p>
</div>
<h3>We send moderation results to Discord for operator review</h3>
<p>
	When automated moderation labels or rejects public content, we send the decision reason, post text
	or other reviewed text, images, DID, and URI to an operator-only Discord channel so the operator
	can distinguish false positives from actual violations. Data sent to Discord is handled under
	Discord's retention and security policies. "Kossori" posts are never sent.
</p>
<h3>Reports and feedback go to an operator-only Discord channel</h3>
<p>
	When you send something with "Tell the moderators", we send your DID, the post text or emoji you
	reported, its author's DID, the URI, the reason you chose, and your comment to an operator-only
	Discord channel. If you report a post in your own "Kossori" thread, its text is included too. We
	never tell the reported person who sent it. If you choose “Mute post” when reporting a post, “Mute
	reaction” when reporting a reaction, or “Mute emoji” when reporting an emoji, we save what you
	reported as one of your mutes once the report is delivered. Neither the person you muted nor the
	person you reported is told.
</p>
<h3>
	The origin you write when reporting an emoji explanation may be used in external search queries
</h3>
<p>
	When you report the explanation of a custom emoji, you can optionally add its "correct origin". We
	send what you write to an operator-only Discord channel, together with your DID, the emoji, and
	the reason you chose, and we also store it on our servers.
</p>
<p>
	Only when the operator has reviewed what you wrote, edited it if necessary, and has the
	explanation rewritten, <strong
		>part of it (up to 80 characters, excluding URLs and @mentions)</strong
	> may be sent as a search query to external search services through the operator-managed search system.
	We never send the full text of a longer entry, but a short entry of up to 80 characters may be used
	almost in full. The query never includes the name, handle, or DID of the person who reported it. However,
	if what you write itself contains personal information, part of that may end up in the query, so please
	do not include personal information.
</p>
<h3>How OpenAI handles it</h3>
<ul>
	<li>OpenAI does <strong>not use what we send to train its models</strong>.</li>
	<li>Logs are retained for <strong>up to 30 days</strong> for abuse monitoring.</li>
</ul>

<h2 id="p6">6. Where information is sent</h2>
<div class="table-scroll">
	<table>
		<thead>
			<tr>
				<th>Recipient</th>
				<th>Content</th>
			</tr>
		</thead>
		<tbody>
			<tr
				><td>YouTube (radio thumbnail display and video playback)</td><td
					>Access information from your device when a thumbnail appears or you play; post text and
					DID are not sent</td
				></tr
			>
			<tr>
				<td>External search engines (Bing, Wikipedia, Wikidata, Exa, and Tavily)</td>
				<td>
					As set out in Section 5 (queries about the research subject only, including checks on the
					origin of an emoji for its explanation; the full post, name, handle, DID, and conversation
					history are excluded. However, part of the origin written in a report on an emoji
					explanation, up to 80 characters, may be included in the query)
				</td>
			</tr>
			<tr>
				<td>Sites linked from posts</td>
				<td>
					As set out in Section 5 (the URL when its content must be checked, and access information
					from the operator's server)
				</td>
			</tr>
			<tr>
				<td>OpenAI (Moderation API for automated moderation)</td>
				<td>
					As set out in Section 5 (public user-generated text and public image URLs; kossori posts
					are excluded)
				</td>
			</tr>
			<tr>
				<td>Discord (operator-only moderation notifications)</td>
				<td>
					Text, images, decision reasons, DID, and URI for public content that was labelled or
					rejected ("Kossori" posts are excluded)
				</td>
			</tr>
			<tr>
				<td>Discord (operator-only reports and feedback)</td>
				<td>
					The text or emoji you reported, the author's and your DID, the URI, the reason, your
					comment, and the origin you wrote when reporting an emoji explanation
				</td>
			</tr>
			<tr>
				<td>Your PDS operator</td>
				<td>Login authentication, reading and writing records</td>
			</tr>
			<tr>
				<td>
					Our email delivery provider (<a
						href="https://resend.com/legal/privacy-policy"
						target="_blank"
						rel="noreferrer noopener">Resend</a
					>, United States)
				</td>
				<td>
					Only for people who signed up on Nagi’s server. Receives your email address and the
					content of the email in order to deliver verification codes and similar messages
				</td>
			</tr>
			<tr>
				<td>Google, Discord and GitHub</td>
				<td>
					Only if you choose to sign up or log in with one of them, you are taken to that service.
					It learns that you are using Nagi, along with details such as your IP address, and handles
					them under its own privacy policy
				</td>
			</tr>
			<tr>
				<td>
					Our hosting provider (<a
						href="https://www.cloudflare.com/privacypolicy/"
						target="_blank"
						rel="noreferrer noopener">Cloudflare</a
					>)
				</td>
				<td> Access records needed to serve the site, such as IP address and browser type </td>
			</tr>
			<tr>
				<td>
					Our analytics provider (<a
						href="https://umami.is/privacy"
						target="_blank"
						rel="noreferrer noopener">Umami</a
					>)
				</td>
				<td>
					Umami Cloud receives the page path (excluding the query string and anything after # in the
					URL), page title, referrer, timestamp, screen size, language, approximate location derived
					from the IP address, and device, OS, and browser type. It also aggregates how pages are
					visited in sequence and how long they are viewed within a single visit. OAuth diagnostics
					send custom events for manual sign-outs, session loss caused by token refresh rejection,
					other session loss, and session recovery outcomes. Diagnostic properties include failure
					category, whether a saved login remains on this device, online status, Locks API availability, browser or PWA display mode, hours since
					the last successful login, and days since you last authorized the login. For push
					notifications, we also send custom events when this device subscribes, unsubscribes
					(turned off in settings, or removed by signing out or similar), is found to have lost its
					subscription, is found to have had its subscription disabled on the server, or
					automatically re-registers a lost subscription on a device where you had turned
					notifications on. Their properties are the notification permission state, browser or PWA
					display mode, whether a new subscription was created, and the number of accounts
					registered for notifications on this device. For fetching the Bot-tan home digest, we
					also send custom events with the reason a fetch was not attempted (OAuth not ready, no
					session, the feature is off, the page is hidden, throttling, or a fetch already in
					progress) or the category of the fetch result (a new digest was found, none was found,
					the fetch failed, permission was missing, or the server does not support it yet),
					together with the kind of trigger (startup or sign-in, returning to the page, focus,
					periodic fetch, showing the home tab, or a push notification) and browser or PWA
					display mode. The same content is not sent again within 30 minutes. Diagnostic events
					use a fixed page path. Passwords, email addresses, error text, where notifications are
					delivered (push endpoint URLs and keys), and the contents or identifiers of a digest
					are not sent. We also count when join buttons appear on screen,
					clicks on those buttons, clicks to create an account, selection of a hosting provider,
					authentication attempts accepted on the login page, when authorization starts and
					succeeds, and the first successful save of a Nagi profile. When you press a share button,
					we send an event with the fixed page type of that page, a fixed value for the destination
					(Nagi, Bluesky, X, copying the link, or saving the image), and a fixed value for what was
					shared (an advent card, a year in review, a fortune, a name card, Bot-tan now, a blog
					article, or a news item). The shared URL, text, and image are not sent. The create-account
					click, hosting provider selection, and authentication events include a fixed value for the
					path selected: signing in with a handle or creating an account. The hosting provider
					selection also includes a fixed value for the chosen provider. These events use fixed page
					types for the event page and the page with the join button, plus the external referrer
					origin (such as https://www.google.com) of the event page. Nothing linked to your account,
					such as your DID or handle, is sent. Umami uses no cookies; visitors are distinguished by
					a hash of the IP address and browser type combined with a value that changes monthly, and
					the IP address itself is not stored in the analytics data. Nothing is sent if your browser
					has Do Not Track enabled. Aggregated data is retained for the period set by the Umami plan
				</td>
			</tr>
			<tr>
				<td>Your browser's push service (Google, Apple, Mozilla, and so on)</td>
				<td>
					Only if you enable notifications. A notification includes the other person's display name
					and roughly the first 80 characters of the post. If you turn on push for Bluesky
					notifications, it also includes the person's Bluesky display name and the start of the
					post
				</td>
			</tr>
			<tr>
				<td>Jetstream, plc.directory</td>
				<td>
					Receiving public records, and resolving DIDs. If you turn on push for Bluesky
					notifications, we also receive public activity addressed to you (replies, mentions,
					quotes, likes, reposts and follows) to find what to notify you about
				</td>
			</tr>
			<tr>
				<td>Bluesky's public AppView</td>
				<td>
					The analysis run when you sign up; if you enable Bluesky linking, posting, liking,
					reposting, replying, muting, bookmarking and fetching notifications; and feeds fetched
					when you open a Bluesky feed tab (sent through your PDS, which shares your signed-in DID).
					If you turn on push for Bluesky notifications, Nagi's servers fetch the person's display
					name, the post text and whether either of you blocks the other through the public API to
					write the notification (not stored)
				</td>
			</tr>
			<tr>
				<td>Bluesky moderation</td>
				<td>
					Only when you choose “Report to Bluesky” on a Bluesky post. The reported post and the
					reason and details you chose (sent through your PDS, which shares your signed-in DID)
				</td>
			</tr>
			<tr>
				<td>External translation services (Kagi, DeepL, Google)</td>
				<td>
					Only when you choose "translate with another service". The site opens with the post text
					in the URL
				</td>
			</tr>
			<tr>
				<td>AI server the operator runs at home</td>
				<td>
					Generating Bot-tan's writing, translating posts, and generating semantic vectors for
					search. Nothing goes to an external provider
				</td>
			</tr>
		</tbody>
	</table>
</div>
<p>
	We do not provide your information to third parties other than the above.
	<strong>We do not provide information to advertising companies.</strong> Umami, described above, is
	the only analytics service we use. This does not apply where disclosure is required by law.
</p>
<p>
	Posting features <strong>create additional records in your own PDS.</strong> With optional Bluesky
	linking, crossposts, replies and quotes to Bluesky posts, likes and reposts, and reply and quote
	settings are created in your PDS as Bluesky posts and related data. Nagi blog posts are also
	created in your PDS as blog data. All of these are public records. Permission for blog posts is
	required when you sign in; Bluesky linking permissions (creating and deleting Bluesky posts
	written from Nagi, likes and reposts, reply and quote settings, reading feeds, and notifications,
	mutes, bookmarks and reports) are requested only when you enable Bluesky linking. We do not ask
	for permission to edit Bluesky posts or to follow or block. Posts shown in a Bluesky feed tab are
	fetched on the spot and are not stored on Nagi's servers. Editing or deleting a Nagi blog post
	updates or removes the matching blog post data, and deleting all of your data from Settings
	removes them as well. Posts written to Bluesky (crossposts, and replies and quotes to Bluesky
	posts), likes and reposts, and reply and quote settings are treated as Bluesky data and
	<strong>are not removed when you delete all of your data from Settings</strong>. They are removed
	only when you delete or undo them in Nagi (including choosing “Also delete the Bluesky copy” when
	deleting a Nagi post). Editing a post on Nagi does not change its Bluesky copy.
</p>

<h2 id="p7">7. What is stored on your device</h2>
<p>
	The Service stores the following in your browser. The information sent to our servers for signed-out post replies, card draws, and
	event participation is as described below.
</p>
<ul>
	<li>
		<strong>Local storage</strong>: The DID you are signed in as, the times of your last
		authorization and last successful login used for OAuth diagnostics, theme, display language,
		OAuth-related crosspost settings, local caches of synced data, your consent state for signed-out
		AI use, a random device value and today’s card for signed-out card draws, and a random device
		value and its result for events you can join while signed out
	</li>
	<li>
		<strong>IndexedDB</strong>: Your OAuth session, legacy device drafts with images that have not
		migrated, and your signed-out “Private on this device” posts and Bot-tan replies
	</li>
</ul>
<p>
	The Service does not use cookies. Except as described below, these are cleared when you sign out
	or clear your browser data.
</p>
<p>
	Signed-out “Private on this device” posts are not used for public posts, search, profiles, or
	automatic analysis. Their text is sent to a short-lived processing area only to generate Bot-tan’s
	reply. It is deleted as soon as your device receives the reply, and within 24 hours if delivery
	does not complete. Section 5 describes handling by the AI provider.
</p>
<p>
	When you draw an Affirmation Card while signed out, the Service sends a random device value to the
	server. The server stores its hash, that day’s card number, and an expiry at the card-day boundary
	to prevent duplicate draws on the same device. If you sign in during that card day, the draw is
	linked to your DID and added to your Card File. The local result is deleted after the boundary,
	and earlier days are not imported later.
</p>
<p>
	For events you can join while signed out, the Service may send a random value created on your
	device to the server and store the result on your device, so that the result stays the same on
	that device and redraws or duplicate participation can be prevented. The server may retain the
	random value or its hash, the result, and content being generated, to the extent needed to
	generate and deliver the result and to prevent duplicates and abuse. The random value and result stored on your device are not erased when you sign out.
	They can be erased by clearing your browser data.
</p>

<h2 id="p8">8. How public your data is</h2>
<ul>
	<li>Posts and profiles on the Service are public AT Protocol records.</li>
	<li>
		Reactions are stored in the private area of your PDS, and are not public records, only if you
		chose your own PDS under “Data storage” and added them after moving. Reading your PDS directly
		does not reveal them to anyone but you and apps you allow. Reactions added before moving,
		reactions by people whose data storage is Nagi, and reactions by people whose PDS does not
		support private areas are public records, and they stay public after moving. Nagi's interface
		and AppView do not show third parties who reacted or another person's reaction history. However,
		reactions that are public records can still be fetched directly from a PDS or displayed by
		applications other than the Service.
	</li>
	<li>
		Data kept in the private area of your PDS (section 2) is not shown to other users or to apps you
		have not allowed. It is not encrypted, however, and the operator of your PDS can read its
		contents.
	</li>
	<li>Mute settings are visible only to you. The person you muted is not notified.</li>
	<li>Your Home list is visible only to you. People you add are not notified.</li>
</ul>
<div class="callout warn">
	<p>
		<strong>"Kossori" (quiet) posts are readable only by you and Bot-tan.</strong> Their text is
		stored on our servers rather than in your PDS, and never appears in shared timelines, search,
		threads, or anyone else's profile. Only you and Bot-tan can reply.
		<strong>The diaries Bot-tan writes are also readable only by you.</strong> Other users see none of
		them: not the text, the title, the date, or the post count.
	</p>
	<p>
		Kossori posts are also never used for the automatic profile analysis that other users can see,
		and the translation feature never translates a Kossori post for anyone.
	</p>
	<p>
		<strong>Kossori posts made before 18 August 2026 remain in your PDS as public records.</strong> The
		Service shows them only to you, but anyone reading your PDS directly can fetch them.
	</p>
	<p>
		Diaries written before they became private to you were stored as public records in Bot-tan's
		PDS. We have moved them to our servers and deleted them from the PDS, but the operator cannot
		remove copies that other applications fetched before the deletion.
	</p>
</div>

<h2 id="p9">9. Retention and deletion</h2>
<div class="callout">
	<p>
		From "Delete data" in Settings, you can
		<strong>delete all of your data described in this Policy from our servers.</strong> Nagi data in
		your PDS is also deleted, as listed below. This cannot be undone. It does not delete an account
		on Nagi’s server (<a href="#p9-account">see below</a>).
		<strong>Deleted data is removed from backups within six months.</strong> The same applies when you
		delete your account on Nagi’s server.
	</p>
</div>

<h3>What is deleted</h3>
<ul>
	<li>Copies of your posts, reactions, profile, and channels</li>
	<li>
		<strong>The text of "Kossori" posts and of diaries.</strong> These have no counterpart in any PDS,
		so this removes them completely.
	</li>
	<li>Nagi post, reaction, and profile records in your PDS</li>
	<li>
		<strong>Nagi data in the private area of your PDS.</strong> The mute settings, Home list, bookmarks
		and folders, drafts and their images, and settings you moved to your own PDS under “Data storage”,
		and reactions you added after moving, including anything left there after switching back to Nagi.
		If the login on your device lacks permission to use the private area, you will be asked to update
		permissions first. Nothing is deleted until you do.
	</li>
	<li>Custom emoji in your PDS that have a marker showing they were created by Nagi</li>
	<li>Semantic vectors used for search</li>
	<li>AI-generated analysis, diaries, card comments, and radio tracks and DJ comments</li>
	<li>Your conversation history with Bot-tan</li>
	<li>
		Notifications, push notification destinations, mute settings, your Home list, bookmarks and
		folders, drafts, and synced settings
	</li>
	<li>The date of birth you declared</li>
	<li>
		Your registration record. If you sign in again after deleting your data, you are registered
		anew, agreeing to the Terms and Policy in effect at that time
	</li>
</ul>
<p>We also delete entries where another user had added you to their Home.</p>

<h3>What is not deleted</h3>
<ul>
	<li>
		<strong>Your visit history and gifts in Bot-tan's Room, and your Discord link.</strong> These belong
		to Bot-tan's Room and community, not to Nagi. They are deliberately left alone so you can keep using
		them after leaving Nagi. If you want them removed, please ask through each of those services.
	</li>
	<li>
		<strong>Other records in your PDS.</strong> This includes Bluesky posts (including crossposts),
		likes, reposts, and reply and quote settings created through Bluesky linking (<a href="#p6"
			>section 6</a
		>), Bluemoji created by other apps and Bluemoji registered before Nagi introduced creation
		markers, and Kossori posts made before 18 August 2026, which are public records in your PDS
		(Kossori posts made since then are not in any PDS, so they do not apply). To remove them
		completely, you must delete them from your PDS yourself.
	</li>
	<li>
		<strong>Your account on Nagi’s server.</strong> Deleting it requires a separate request (<a
			href="#p9-account">see below</a
		>).
	</li>
	<li>
		Copies of public records fetched or cached by other AppViews or search engines. These are
		outside the operator's control.
	</li>
	<li>
		Anonymous, aggregated traffic statistics in Umami. They are not retained in association with an
		individual user, so they cannot be deleted account by account.
	</li>
</ul>
<p>
	Reactions by other users that used your custom emoji remain as those users' data. After the
	Service's copy of the emoji is deleted, its fallback name is displayed instead of the image.
</p>
<p>
	We keep a record of how often features are used for statistical purposes; when you delete your
	data, we unlink those records from your DID.
</p>

<h3 id="p9-account">Deleting your account on Nagi’s server</h3>
<p>
	“Delete data” in Settings removes the data Nagi uses for display and features. It does not delete
	your account on Nagi’s server. To delete that account, please contact us at the address in
	<a href="#p12">Section 12</a>. Doing so removes your email address, login information, information
	from other services, posts and other account data from the server. Records in the AT Protocol’s
	public directory (plc.directory) are not fully erased (<a href="#p2">Section 2</a>).
</p>

<h2 id="p10">10. Age verification</h2>
<p>Content carrying adult labels is not shown to accounts under 18.</p>
<h3>How we handle your date of birth</h3>
<ul>
	<li>
		Providing it is optional. If you do not, you are treated as being under 18 and content carrying
		adult labels is not shown to you.
	</li>
	<li>
		It is stored <strong>only in the Service's database</strong>, never as a record in your PDS
		(records in a PDS are readable by anyone).
	</li>
	<li>
		<strong>Your full date of birth, birth year, and age are never shown to other users.</strong> It is
		used for age-based display controls and birthday celebrations such as a card. Because balloons appear
		on your profile on your birthday, people who visit that day can learn the month and day.
	</li>
	<li>Deleting all your account data deletes your date of birth too.</li>
	<li>You can set it only once and cannot change it afterwards.</li>
</ul>

<h2 id="p11">11. Changes to this Policy</h2>
<p>
	This Policy may change. Where a change materially affects what information we handle or where it
	is sent, we will announce it on the Service.
</p>

<h2 id="p12">12. Contact</h2>
<p>
	For questions about this Policy, or requests about how your data is handled, please use the
	following:
</p>
<ul>
	<li>Email: <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a></li>
	<li>
		Site: <a href={CONTACT_SITE} target="_blank" rel="noreferrer noopener">{CONTACT_SITE}</a>
	</li>
</ul>

<h2 id="p13">13. Governing language</h2>
<p>
	This English text is provided for convenience. If there is any discrepancy between the Japanese
	and English versions, the original Japanese version prevails.
</p>
