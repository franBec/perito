@claims @flow:approvals
Feature: Approvals queue

  Scenario: Advisor approves the drafted client email from the queue
    Given I am on the login page
    When I sign in with the demo password
    Then I see the claims desk
    When I open the new claim page
    And I load the demo packet
    Then I land on a claim detail page
    And I eventually see the claim state "Documents pending"
    And I eventually see the client email awaiting approval
    When I open the approvals page
    Then I eventually see a client email approval for "declaração amigável"
    And I see the approvals queue age
    When I approve the email from the queue
    Then I eventually see no approval for the claim
    When I open the claim page from the approvals queue
    Then I eventually see the client email as "Sent"
    And I see the client email outbox status "Sent"
