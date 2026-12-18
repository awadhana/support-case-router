# Scenario results: S1 to S5

The five scenarios from the brief, sent through `POST /api/cases` of the running stack by `npm run scenarios` and read back from `GET /api/cases/:id/explanation`. Nothing here is written by hand: rerun the script to regenerate this file.

Times are UTC unless a zone is named. Each scenario is sent with its own received time, in the order the cases arrive, on top of the seeded scenario week.

| Case | Account | Severity | Received | Owner | The system's explanation |
|---|---|---|---|---|---|
| S1 | Driftwood Games (criticality 2) | Sev-3 | 2027-03-15 14:30 UTC | Liam O'Connor | Assigned to Liam O'Connor, ranked first of 3 eligible L1 agents, with a skill match of 60%. |
| S2 | Granite Payments (criticality 5) | Sev-1 | 2027-03-17 15:30 UTC | Carla Mendes | Assigned to Carla Mendes, ranked first of 1 eligible L2 agent, with a skill match of 80%. |
| S3 | Fjord Energy (criticality 4) | Sev-2 | 2027-03-19 21:30 UTC | Escalated | Escalated as urgent: no L2 agent and no L3 agent was eligible when the case arrived. |
| S4 | Copperleaf Retail (criticality 1) | Sev-1 | 2027-03-18 02:00 UTC | Escalated | Escalated: no L1 agent and no L3 agent was eligible when the case arrived. |
| S5 | Ironbark Mining (criticality 4) | Sev-2 | 2027-03-16 06:00 UTC | Arjun Nair | Assigned to Arjun Nair, ranked first of 1 eligible L2 agent, with a skill match of 100%. |

## S1: Ingestion lag on events pipeline

- **Input:** Driftwood Games, criticality 2, Sev-3, needs ingestion, received 2027-03-15 14:30 UTC
- **Result:** assigned to **Liam O'Connor** (target level L1)
- **The system's explanation:** Assigned to Liam O'Connor, ranked first of 3 eligible L1 agents, with a skill match of 60%.
- **Notification:** none (Sev-3 assignment)
- **Case created by this run:** `CASE-QE3E3Q`. Same result as the seeded `S1`: yes

| Rank | Eligible agent | Skill match | Assigned in the 7 days before | Local time |
|---|---|---|---|---|
| 1 | Liam O'Connor (winner) | 60% | 0 | Tue 2027-03-16 01:30 Australia/Sydney |
| 2 | Ben Osei | 40% | 0 | Mon 2027-03-15 08:30 America/Denver |
| 3 | Sofia Lindqvist | 0%, no skill match | 0 | Mon 2027-03-15 15:30 Europe/Berlin |

| Excluded agent | Why | Local time |
|---|---|---|
| Ada Park | on time off | Mon 2027-03-15 10:30 America/New_York |
| Arjun Nair | other level, not working | Mon 2027-03-15 20:00 Asia/Kolkata |
| Carla Mendes | other level | Mon 2027-03-15 07:30 America/Los_Angeles |
| Dev Raman | other level, on time off | Mon 2027-03-15 10:30 America/New_York |
| Mei Tanaka | other level, not working | Mon 2027-03-15 23:30 Asia/Tokyo |
| Omar Haddad | other level | Mon 2027-03-15 15:30 Europe/Berlin |
| Tunde Bakare | severity not allowed | Mon 2027-03-15 14:30 Europe/London |

## S2: Replica out of sync on payments cluster

- **Input:** Granite Payments, criticality 5, Sev-1, needs replication, received 2027-03-17 15:30 UTC
- **Result:** assigned to **Carla Mendes** (target level L2)
- **The system's explanation:** Assigned to Carla Mendes, ranked first of 1 eligible L2 agent, with a skill match of 80%.
- **Notification:** webhook to the agent (mock)
- **Case created by this run:** `CASE-25G4T2`. Same result as the seeded `S2`: yes

| Rank | Eligible agent | Skill match | Assigned in the 7 days before | Local time |
|---|---|---|---|---|
| 1 | Carla Mendes (winner) | 80% | 2 | Wed 2027-03-17 08:30 America/Los_Angeles |

| Excluded agent | Why | Local time |
|---|---|---|
| Ada Park | other level, on time off, severity not allowed | Wed 2027-03-17 11:30 America/New_York |
| Arjun Nair | not working, severity not allowed | Wed 2027-03-17 21:00 Asia/Kolkata |
| Ben Osei | other level, severity not allowed | Wed 2027-03-17 09:30 America/Denver |
| Dev Raman | other level, on time off | Wed 2027-03-17 11:30 America/New_York |
| Liam O'Connor | other level, severity not allowed | Thu 2027-03-18 02:30 Australia/Sydney |
| Mei Tanaka | other level, not working, on time off | Thu 2027-03-18 00:30 Asia/Tokyo |
| Omar Haddad | on time off | Wed 2027-03-17 16:30 Europe/Berlin |
| Sofia Lindqvist | other level, not working | Wed 2027-03-17 16:30 Europe/Berlin |
| Tunde Bakare | other level, severity not allowed | Wed 2027-03-17 15:30 Europe/London |

## S3: Kafka consumer stalled

- **Input:** Fjord Energy, criticality 4, Sev-2, needs kafka-integration, received 2027-03-19 21:30 UTC
- **Result:** **escalated** (target level L2)
- **The system's explanation:** Escalated as urgent: no L2 agent and no L3 agent was eligible when the case arrived.
- **Notification:** escalation channel, urgent (mock)
- **Case created by this run:** `CASE-PLYP3W`. Same result as the seeded `S3`: yes

| Excluded agent | Why | Local time |
|---|---|---|
| Ada Park | other level, not working, on time off | Fri 2027-03-19 17:30 America/New_York |
| Arjun Nair | not working | Sat 2027-03-20 03:00 Asia/Kolkata |
| Ben Osei | other level, severity not allowed | Fri 2027-03-19 15:30 America/Denver |
| Carla Mendes | not working | Fri 2027-03-19 14:30 America/Los_Angeles |
| Dev Raman | on time off | Fri 2027-03-19 17:30 America/New_York |
| Liam O'Connor | other level, not working | Sat 2027-03-20 08:30 Australia/Sydney |
| Mei Tanaka | not working | Sat 2027-03-20 06:30 Asia/Tokyo |
| Omar Haddad | not working | Fri 2027-03-19 22:30 Europe/Berlin |
| Sofia Lindqvist | other level, not working, no Sev-2 for EMEA L1 after 15:00 | Fri 2027-03-19 22:30 Europe/Berlin |
| Tunde Bakare | other level, not working, severity not allowed, no Sev-2 for EMEA L1 after 15:00 | Fri 2027-03-19 21:30 Europe/London |

## S4: Locked out after role change

- **Input:** Copperleaf Retail, criticality 1, Sev-1, needs security-access, received 2027-03-18 02:00 UTC
- **Result:** **escalated** (target level L1)
- **The system's explanation:** Escalated: no L1 agent and no L3 agent was eligible when the case arrived.
- **Notification:** escalation channel (mock)
- **Case created by this run:** `CASE-BROJLW`. Same result as the seeded `S4`: yes

| Excluded agent | Why | Local time |
|---|---|---|
| Ada Park | not working, on time off, severity not allowed | Wed 2027-03-17 22:00 America/New_York |
| Arjun Nair | other level, not working, severity not allowed | Thu 2027-03-18 07:30 Asia/Kolkata |
| Ben Osei | not working, severity not allowed | Wed 2027-03-17 20:00 America/Denver |
| Carla Mendes | other level, not working | Wed 2027-03-17 19:00 America/Los_Angeles |
| Dev Raman | not working, on time off | Wed 2027-03-17 22:00 America/New_York |
| Liam O'Connor | not working, severity not allowed | Thu 2027-03-18 13:00 Australia/Sydney |
| Mei Tanaka | on time off | Thu 2027-03-18 11:00 Asia/Tokyo |
| Omar Haddad | other level, not working | Thu 2027-03-18 03:00 Europe/Berlin |
| Sofia Lindqvist | not working | Thu 2027-03-18 03:00 Europe/Berlin |
| Tunde Bakare | not working, severity not allowed | Thu 2027-03-18 02:00 Europe/London |

## S5: SSO users missing grants

- **Input:** Ironbark Mining, criticality 4, Sev-2, needs security-access, received 2027-03-16 06:00 UTC
- **Result:** assigned to **Arjun Nair** (target level L2)
- **The system's explanation:** Assigned to Arjun Nair, ranked first of 1 eligible L2 agent, with a skill match of 100%.
- **Notification:** webhook to the agent (mock)
- **Case created by this run:** `CASE-YANWER`. Same result as the seeded `S5`: yes

| Rank | Eligible agent | Skill match | Assigned in the 7 days before | Local time |
|---|---|---|---|---|
| 1 | Arjun Nair (winner) | 100% | 1 | Tue 2027-03-16 11:30 Asia/Kolkata |

| Excluded agent | Why | Local time |
|---|---|---|
| Ada Park | other level, not working, on time off | Tue 2027-03-16 02:00 America/New_York |
| Ben Osei | other level, not working, severity not allowed | Tue 2027-03-16 00:00 America/Denver |
| Carla Mendes | not working | Mon 2027-03-15 23:00 America/Los_Angeles |
| Dev Raman | other level, not working, on time off | Tue 2027-03-16 02:00 America/New_York |
| Liam O'Connor | other level, not working | Tue 2027-03-16 17:00 Australia/Sydney |
| Mei Tanaka | other level | Tue 2027-03-16 15:00 Asia/Tokyo |
| Omar Haddad | not working | Tue 2027-03-16 07:00 Europe/Berlin |
| Sofia Lindqvist | other level, not working | Tue 2027-03-16 07:00 Europe/Berlin |
| Tunde Bakare | other level, not working, severity not allowed | Tue 2027-03-16 06:00 Europe/London |
