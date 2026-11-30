@claims @flow:submission
Feature: Claim submission and receipt

  Background:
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
    And I see the claim submission status "Ready"

  Scenario: Advisor approves and the forced outage retries once
    When I request submission approval
    Then I eventually see the claim submission status "Awaiting approval"
    And I eventually see the claim state "Awaiting approval"
    When I open the approvals page
    Then I eventually see a submission approval for "atlantica-claim-form.pdf"
    When I open the claim page from the submission approval
    And I enable the simulated insurer outage
    And I approve the submission
    Then I eventually see the claim submission status "Submitted"
    And I eventually see the claim state "Submitted"
    And I see the submission receipt reference
    And I see the submission took 2 attempts
    And I see the submission gateway "Mock"

  Scenario: Advisor rejects the submission
    When I request submission approval
    Then I eventually see the claim submission status "Awaiting approval"
    When I reject the submission with reason "Franquia por confirmar com o cliente."
    Then I eventually see the claim submission status "Rejected"
    And I eventually see the claim state "Needs human review"
    And I see no submission receipt
