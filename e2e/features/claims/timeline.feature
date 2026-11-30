@claims @flow:timeline
Feature: Case timeline, trace and audit chain

  Scenario: Advisor reviews the timeline, audit chain and trace export
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I load the demo packet
    Then I land on a claim detail page
    And I eventually see the claim state "Documents pending"
    And I eventually see the client email awaiting approval
    When I approve the client email
    And I simulate the client reply
    Then I eventually see the claim state "Coverage checked"
    And I eventually see the claim form status "Needs input"
    When I fill the claim form field "Event date and time" with "2026-01-12 14:30"
    And I fill the claim form field "Event place" with "Avenida da Liberdade, Lisboa"
    And I save the claim form inputs
    Then I eventually see the claim state "Form filled"
    When I request submission approval
    Then I eventually see the claim submission status "Awaiting approval"
    When I enable the simulated insurer outage
    And I approve the submission
    Then I eventually see the claim submission status "Submitted"
    And I see the submission took 2 attempts
    When I open the case timeline
    Then I see the timeline event "Claim received"
    And I see the timeline event "Claim facts extracted"
    And I see the timeline event "Policy matched"
    And I see the timeline event "Documents checked"
    And I see the timeline event "Client email sent"
    And I see the timeline event "Client reply received"
    And I see the timeline event "Coverage assessed"
    And I see the timeline event "Claim form filled"
    And I see the timeline event "Submission requested"
    And I see the timeline event "Submission approved"
    And I see the timeline event "Submission attempt"
    And I see the timeline event "Submission retry"
    And I see the timeline event "Submission succeeded"
    And I see the audit status "Audit verified"
    When I open the trace from the timeline event "Coverage assessed"
    Then I see the trace run kind "Coverage"
    And I see a trace step
    And I see a trace call
    When I download the trace JSON
    Then the trace JSON is valid and contains no secrets
    When I open the audit page
    Then I see the audit chain status "Verified"
    And I see at least one audit event
