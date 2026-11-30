@claims @flow:handover
Feature: Handover queue

  Scenario: Advisor reviews the seeded adversarial cases
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the handover page
    Then I eventually see a handover case for "INJURY"
    And I eventually see a handover case for "COVERAGE_EXCLUSION"
    And I eventually see a handover case for "UNMATCHED_POLICY"
    And I eventually see a handover case for "PROMPT_INJECTION"
    And I see a recommended action for the "INJURY" handover case
    And I see the handover SLA for the "INJURY" handover case
    When I open the handover case for "PROMPT_INJECTION"
    Then I eventually see the claim state "Needs human review"
    And I see the escalation reason "PROMPT_INJECTION"
    And I eventually see the coverage status "Escalated"
    And I see the escalation was not sent label

  Scenario: Advisor rejects a client email, then redrafts it from the handover queue
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I load the demo packet
    Then I land on a claim detail page
    And I eventually see the claim state "Documents pending"
    And I eventually see the client email awaiting approval
    When I reject the client email with reason "The client called the desk. A shorter email is better."
    Then I eventually see the claim state "Needs human review"
    When I open the handover page
    Then I eventually see a handover case for "CLIENT_EMAIL_REJECTED"
    When I assign the "CLIENT_EMAIL_REJECTED" handover case to me
    And I resolve the "CLIENT_EMAIL_REJECTED" handover case with "REDRAFT_EMAIL" and note "Send a shorter email and ask only for the declaration."
    Then I eventually see the resolved handover case for "CLIENT_EMAIL_REJECTED"
    When I open the resolved handover case for "CLIENT_EMAIL_REJECTED"
    Then I eventually see the claim state "Documents pending"
    And I eventually see the client email awaiting approval
    When I open the approvals page
    Then I eventually see a client email approval for "declaração amigável"
